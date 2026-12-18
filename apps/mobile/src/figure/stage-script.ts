// 웹은 카드·말풍선과 탭 판정을 계속 담당한다. 좌표와 제스처만 전달하고 프레임은 GLView에서 그린다.
export const stageScript = String.raw`
(function () {
  if (window.sceneLogFigureInstalled || !window.ReactNativeWebView) return;
  window.sceneLogFigureInstalled = true;
  function send(message) {
    window.ReactNativeWebView.postMessage(JSON.stringify(message));
  }

  window.mountGlassFigure = function (scene, options) {
    const stage = scene.parentElement;
    const poster = scene.previousElementSibling;
    if (!stage || !poster) return null;
    const id = String(Date.now()) + '-' + String(Math.random());
    let firstFrameDrawn = false;
    let disposed = false;
    let scrolling = false;
    let scrollTimer;
    let pendingFrame;
    let active = false;
    const background = document.body.style.backgroundColor;
    scene.style.pointerEvents = 'none';
    poster.style.touchAction = 'pan-y';
    poster.style.transition = 'none';

    function showPoster() {
      stage.style.background = '';
      poster.style.opacity = '';
      document.body.style.backgroundColor = background;
    }

    function pause() {
      active = false;
      showPoster();
      send({ type: 'pause', id });
    }

    function syncStage() {
      pendingFrame = undefined;
      if (disposed) return;
      const rect = stage.getBoundingClientRect();
      const inView = !scene.hidden && !document.hidden && !scrolling &&
        !document.querySelector('dialog[open]') && rect.bottom > 0 &&
        rect.top < window.innerHeight && rect.width > 0 && rect.height > 0;
      if (!inView) {
        if (active) pause();
        return;
      }
      active = true;
      send({
        type: 'stage', id, width: rect.width, height: rect.height,
        left: rect.left, top: rect.top, viewport: window.innerWidth
      });
    }

    function scheduleSync() {
      if (pendingFrame === undefined) pendingFrame = requestAnimationFrame(syncStage);
    }

    function handleScroll() {
      // 스크롤 도중에는 웹의 같은 자세 포스터를 사용해 두 화면의 위치가 어긋나지 않게 한다.
      if (!scrolling) {
        scrolling = true;
        if (active) pause();
      }
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(function () {
        scrolling = false;
        scheduleSync();
      }, 90);
    }

    function follow(event) {
      if (!active || !event.isPrimary) return;
      const bounds = stage.getBoundingClientRect();
      send({
        type: 'look', id,
        x: (event.clientX - bounds.left) / bounds.width * 2 - 1,
        y: (event.clientY - bounds.top) / bounds.height * 2 - 0.63
      });
    }

    function release() { send({ type: 'release', id }); }

    function handleFrame(event) {
      if (event.detail !== id || disposed || !active) return;
      if (!firstFrameDrawn) options.onFirstDraw();
      firstFrameDrawn = true;
      document.body.style.backgroundColor = 'transparent';
      stage.style.background = 'transparent';
      poster.style.opacity = '0';
    }

    function handleFailure(event) {
      if (event.detail !== id || disposed) return;
      showPoster();
      options.onContextLost();
    }

    function handleAnimationEnd(event) {
      if (event.target.contains(stage)) scheduleSync();
    }

    const resize = new ResizeObserver(scheduleSync);
    resize.observe(stage);
    resize.observe(document.body);
    const visibility = new MutationObserver(scheduleSync);
    visibility.observe(scene, { attributes: true, attributeFilter: ['hidden'] });
    visibility.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
    window.addEventListener('scenelog-frame', handleFrame);
    window.addEventListener('scenelog-failure', handleFailure);
    window.addEventListener('scenelog-layout', scheduleSync);
    window.addEventListener('animationend', handleAnimationEnd);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', scheduleSync);
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', scheduleSync);
    document.addEventListener('visibilitychange', scheduleSync);
    stage.addEventListener('pointermove', follow);
    stage.addEventListener('pointerdown', follow);
    stage.addEventListener('pointercancel', release);
    stage.addEventListener('pointerup', release);
    scheduleSync();
    return {
      tapGlasses: function () { send({ type: 'glasses', id }); },
      destroy: function () {
        disposed = true;
        clearTimeout(scrollTimer);
        if (pendingFrame !== undefined) cancelAnimationFrame(pendingFrame);
        resize.disconnect();
        visibility.disconnect();
        window.removeEventListener('scenelog-frame', handleFrame);
        window.removeEventListener('scenelog-failure', handleFailure);
        window.removeEventListener('scenelog-layout', scheduleSync);
        window.removeEventListener('animationend', handleAnimationEnd);
        window.removeEventListener('pagehide', pause);
        window.removeEventListener('pageshow', scheduleSync);
        window.removeEventListener('scroll', handleScroll);
        window.removeEventListener('resize', scheduleSync);
        document.removeEventListener('visibilitychange', scheduleSync);
        stage.removeEventListener('pointermove', follow);
        stage.removeEventListener('pointerdown', follow);
        stage.removeEventListener('pointercancel', release);
        stage.removeEventListener('pointerup', release);
        showPoster();
        poster.style.transition = '';
        poster.style.touchAction = '';
        scene.style.pointerEvents = '';
        send({ type: 'dispose', id });
      }
    };
  };
  window.dispatchEvent(new Event('scenelog-bridge-ready'));
})();
true;
`;
