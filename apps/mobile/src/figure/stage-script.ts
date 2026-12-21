// 웹은 카드·말풍선과 탭 판정을 계속 담당한다. 좌표와 제스처만 전달하고 프레임은 GLView에서 그린다.
export const stageScript = String.raw`
(function () {
  if (window.sceneLogFigureInstalled || !window.ReactNativeWebView) return;
  window.sceneLogFigureInstalled = true;
  const EYE_HEIGHT_RATIO = 0.315;
  // 웹의 포스터 탭 허용 거리와 일치시킨다.
  const TAP_SLOP_PX = 8;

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
    let drag = null;
    let lookFrame;
    const background = document.body.style.backgroundColor;
    scene.style.pointerEvents = 'none';
    poster.style.touchAction = 'pan-y';
    poster.style.userSelect = 'none';
    poster.style.webkitUserSelect = 'none';
    poster.style.webkitTouchCallout = 'none';
    poster.style.transition = 'none';

    // WebView는 첫 이동 전에 스크롤 방향을 정한다. 머리 위에서만 양방향을 미리 확보한다.
    const headZone = document.createElement('span');
    Object.assign(headZone.style, {
      position: 'absolute', left: '50%', top: EYE_HEIGHT_RATIO * 100 + '%',
      transform: 'translate(-50%, -50%)', height: '50%', aspectRatio: '0.92',
      maxWidth: '70%', borderRadius: '50%', touchAction: 'none', pointerEvents: 'none'
    });
    poster.appendChild(headZone);

    function showPoster() {
      headZone.style.pointerEvents = 'none';
      stage.style.background = '';
      poster.style.opacity = '';
      document.body.style.backgroundColor = background;
    }

    function pause() {
      release();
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
      if (drag && (scene.hidden || document.hidden || document.querySelector('dialog[open]'))) {
        release();
      }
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

    function sendLook() {
      lookFrame = undefined;
      if (!drag) return;
      const { bounds, x, y } = drag;
      send({
        type: 'look', id,
        x: (x - bounds.left) / bounds.width * 2 - 1,
        y: ((y - bounds.top) / bounds.height - EYE_HEIGHT_RATIO) * 2
      });
    }

    function startDrag(point) {
      if (!active || drag) return;
      const bounds = stage.getBoundingClientRect();
      const { clientX: x, clientY: y } = point;
      drag = {
        bounds, startX: x, startY: y, x, y,
        pointerId: point.pointerId, touchId: point.identifier,
        startsOnHead: point.target === headZone, hasMoved: false
      };
      sendLook();
    }

    function moveDrag(point) {
      drag.x = point.clientX;
      drag.y = point.clientY;
      // 한 화면을 그리는 동안 들어온 좌표 중 마지막 값만 네이티브에 전달한다.
      if (lookFrame === undefined) lookFrame = requestAnimationFrame(sendLook);
    }

    function release() {
      if (!drag) return;
      if (lookFrame !== undefined) cancelAnimationFrame(lookFrame);
      lookFrame = undefined;
      drag = null;
      send({ type: 'release', id });
    }

    function startTouch(event) {
      if (event.touches.length !== 1) return;
      startDrag(event.touches[0]);
    }

    function findActiveTouch(event) {
      if (!drag || drag.touchId === undefined) return;
      return Array.from(event.changedTouches).find(touch => touch.identifier === drag.touchId);
    }

    function moveTouch(event) {
      const touch = findActiveTouch(event);
      if (!touch) return;
      if (!drag.hasMoved) {
        const dx = touch.clientX - drag.startX;
        const dy = touch.clientY - drag.startY;
        if (Math.hypot(dx, dy) <= TAP_SLOP_PX) return;
        // 여백에서 세로로 시작한 동작만 페이지 스크롤에 맡긴다.
        if (!drag.startsOnHead && Math.abs(dy) > Math.abs(dx)) {
          release();
          return;
        }
        drag.hasMoved = true;
      }
      if (event.cancelable) event.preventDefault();
      moveDrag(touch);
    }

    function endTouch(event) {
      if (!findActiveTouch(event)) return;
      // 드래그 후 원래 자리로 돌아와도 머리나 안경 탭으로 처리하지 않는다.
      if (drag.hasMoved && event.cancelable) event.preventDefault();
      release();
    }

    function startPointer(event) {
      // 같은 손가락의 TouchEvent와 PointerEvent를 중복 처리하지 않는다.
      if (event.pointerType === 'touch' && window.TouchEvent) return;
      if (event.isPrimary && event.button === 0) startDrag(event);
    }

    function movePointer(event) {
      if (drag && drag.pointerId === event.pointerId) moveDrag(event);
    }

    function endPointer(event) {
      if (drag && drag.pointerId === event.pointerId) release();
    }

    function handleFrame(event) {
      if (event.detail !== id || disposed || !active) return;
      if (!firstFrameDrawn) options.onFirstDraw();
      firstFrameDrawn = true;
      document.body.style.backgroundColor = 'transparent';
      stage.style.background = 'transparent';
      poster.style.opacity = '0';
      headZone.style.pointerEvents = 'auto';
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
    poster.addEventListener('touchstart', startTouch, { passive: true });
    poster.addEventListener('touchmove', moveTouch, { passive: false });
    poster.addEventListener('touchend', endTouch);
    poster.addEventListener('touchcancel', endTouch);
    poster.addEventListener('pointerdown', startPointer);
    poster.addEventListener('pointermove', movePointer);
    poster.addEventListener('pointerup', endPointer);
    poster.addEventListener('pointercancel', endPointer);
    poster.addEventListener('lostpointercapture', endPointer);
    scheduleSync();
    return {
      tapGlasses: function () { send({ type: 'glasses', id }); },
      destroy: function () {
        release();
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
        poster.removeEventListener('touchstart', startTouch);
        poster.removeEventListener('touchmove', moveTouch);
        poster.removeEventListener('touchend', endTouch);
        poster.removeEventListener('touchcancel', endTouch);
        poster.removeEventListener('pointerdown', startPointer);
        poster.removeEventListener('pointermove', movePointer);
        poster.removeEventListener('pointerup', endPointer);
        poster.removeEventListener('pointercancel', endPointer);
        poster.removeEventListener('lostpointercapture', endPointer);
        showPoster();
        headZone.remove();
        poster.style.transition = '';
        poster.style.touchAction = '';
        poster.style.userSelect = '';
        poster.style.webkitUserSelect = '';
        poster.style.webkitTouchCallout = '';
        scene.style.pointerEvents = '';
        send({ type: 'dispose', id });
      }
    };
  };
  window.dispatchEvent(new Event('scenelog-bridge-ready'));
})();
true;
`;
