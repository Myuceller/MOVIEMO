/*!
 * glass-figure.js — a translucent glass figure that looks toward the pointer, wears glasses it pushes up
 * when you tap them, and fans out a row of cards when you tap its head. No dependencies.
 *
 *   <div id="figure" style="width:100%;height:100vh"></div>
 *   <script src="glass-figure.js"></script>
 *   <script>
 *     var figure = mountGlassFigure(document.getElementById('figure'), {
 *       accent: '#ff8a1f',                              // glasses + card accent colour
 *       cards: [{ label: 'Watched · 2024.03.14', title: 'Paper Lanterns', lines: ['★★★★☆', 'Drama · 112 min', 'Rainy Sunday rewatch'] }],
 *       onCardClick: function (index) {},               // a card was tapped
 *       onToggle: function (isOpen) {},                 // cards opened / closed
 *       offsetX: 0, zoom: 0, hint: true, blur: 15, startOpen: false
 *     });
 *     // figure.open(), figure.close(), figure.isOpen(), figure.setCards([...]),
 *     // figure.pushGlasses('side' | 'middle'), figure.nod(), figure.pulse(), figure.destroy()
 *   </script>
 *
 * The container needs a size (width and height). Interactions: move/drag = the head follows; tap the glasses = hand pushes
 * them up (3 taps in a row = middle finger on the bridge); tap the head = cards rise; drag sideways = turn the row;
 * swipe down or Esc = cards fly away.
 */
(function (root) {
  'use strict';
  var workerUrl = typeof document !== 'undefined' && document.currentScript && document.currentScript.src
    ? new URL('glass-figure-worker.js', document.currentScript.src).href
    : '/glass-figure/glass-figure-worker.js';
  var workerTimeoutMs = 8000;

  var SAMPLE_CARDS = [
    { label: 'Watched · 2024.03.14', title: 'Paper Lanterns', lines: ['★★★★☆', 'Drama · 112 min', 'Rainy Sunday rewatch'] },
    { label: 'Watched · 2024.05.02', title: 'Night Ferry', lines: ['★★★★★', 'Thriller · 98 min', 'Saw it twice in a week'] },
    { label: 'Watched · 2024.06.21', title: 'The Quiet Orchard', lines: ['★★★☆☆', 'Family · 104 min', 'Slow, but the ending lands'] },
    { label: 'Watched · 2024.08.09', title: 'Salt & Neon', lines: ['★★★★☆', 'Romance · 121 min', 'Best soundtrack this year'] },
    { label: 'Watched · 2024.09.30', title: 'Low Tide', lines: ['★★★★★', 'Mystery · 109 min', 'Did not see the twist coming'] },
    { label: 'Watched · 2024.11.17', title: 'Glass Summer', lines: ['★★★☆☆', 'Coming of age · 95 min', 'Pretty, a little thin'] },
    { label: 'Watched · 2025.01.05', title: 'Seventeen Stairs', lines: ['★★★★☆', 'Horror · 91 min', 'Watched with the lights on'] },
    { label: 'Watched · 2025.02.22', title: 'After the Parade', lines: ['★★★★★', 'Comedy · 102 min', 'Laughed the whole way home'] },
    { label: 'Watched · 2025.04.11', title: 'North of Morning', lines: ['★★★★☆', 'Road movie · 117 min', 'Made me want to drive north'] },
    { label: 'Watched · 2025.06.03', title: 'Small Hours', lines: ['★★★☆☆', 'Documentary · 84 min', 'Quiet and honest'] }
  ];
  var CSS = [
    '.gf-root{position:relative;overflow:hidden;touch-action:pan-y;background:#ebe8fb;--gf-ink:#0d0f2e;--gf-muted:#595d85;--gf-accent:#ff8a1f;-webkit-user-select:none;user-select:none}',
    '.gf-root [hidden]{display:none!important}',
    '.gf-root>canvas{display:block;width:100%;height:100%;transition:filter .18s ease-out}',
    '@media(prefers-reduced-motion:reduce){.gf-root>canvas{transition:none}}',
    '.gf-root.gf-open{cursor:grab;touch-action:none}',
    '.gf-root.gf-open:active{cursor:grabbing}',
    '.gf-ring{position:absolute;left:50%;top:62%;width:0;height:0;perspective:1500px;transform-style:preserve-3d;pointer-events:none;z-index:1}',
    '.gf-card{position:absolute;left:0;top:0;box-sizing:border-box;width:var(--cw,220px);height:var(--ch,310px);display:flex;flex-direction:column;padding:calc(var(--cw,220px)*.085) calc(var(--cw,220px)*.09);border-radius:20px;background:linear-gradient(160deg,rgba(255,255,255,.82),rgba(255,255,255,.5));color:var(--gf-ink);box-shadow:inset 0 0 0 1px rgba(255,255,255,.95),0 34px 60px -34px rgba(40,44,130,.45);will-change:transform,opacity;opacity:0;pointer-events:auto}',
    '.gf-card small{font-size:calc(var(--cw,220px)*.046);font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--gf-muted);font-variant-numeric:tabular-nums}',
    '.gf-card b{margin-top:7%;font-size:calc(var(--cw,220px)*.135);font-weight:400;letter-spacing:-.035em;line-height:1.06;text-wrap:balance}',
    '.gf-card ul{margin:auto 0 0;padding:0;list-style:none;display:grid;gap:.4em;font-size:calc(var(--cw,220px)*.054);color:var(--gf-muted)}',
    '.gf-card li{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.gf-card li::before{content:"";display:inline-block;width:.34em;height:.34em;margin-right:.65em;border-radius:50%;background:var(--gf-accent);vertical-align:middle}',
    '.gf-card li:first-child{color:var(--gf-accent);letter-spacing:.08em}',
    '.gf-hint{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);z-index:2;display:inline-flex;align-items:center;gap:8px;white-space:nowrap;padding:9px 16px;border-radius:999px;font-size:13px;font-weight:500;color:var(--gf-ink);background:rgba(255,255,255,.4);box-shadow:inset 0 0 0 1px rgba(255,255,255,.8);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);pointer-events:none;transition:opacity .6s ease}',
    '.gf-hint.is-used{opacity:0}',
    '.gf-hint i{width:6px;height:6px;border-radius:50%;background:#ff4f86;box-shadow:0 0 10px #ff4f86}'
  ].join('\n');

  function mountGlassFigure(stage, opts) {
    opts = opts || {};
    if (!document.getElementById('gf-style')) { var st = document.createElement('style'); st.id = 'gf-style'; st.textContent = CSS; document.head.appendChild(st); }
    stage.classList.add('gf-root');
    var accentHex = String(opts.accent || '#ff8a1f').replace('#', '');
    if (accentHex.length !== 6) accentHex = 'ff8a1f';
    stage.style.setProperty('--gf-accent', '#' + accentHex);
    var blurMax = opts.blur == null ? 15 : opts.blur;
    var canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'A translucent glass figure wearing glasses');
    var ring = document.createElement('div'); ring.className = 'gf-ring'; ring.hidden = true;
    var hint = document.createElement('div'); hint.className = 'gf-hint'; hint.innerHTML = '<i></i><span></span>';
    var hintText = hint.lastChild;
    if (opts.hint === false) hint.hidden = true;
    stage.appendChild(canvas); stage.appendChild(ring); stage.appendChild(hint);
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var listeners = [], observers = [], dead = false;
    function on(t, type, fn, o) { t.addEventListener(type, fn, o); listeners.push([t, type, fn, o]); }
    var fig = { yaw: 0, pitch: 0, vy: 0, vp: 0, ty: 0, tp: 0, pulse: 0, last: -1e9, used: false, slide: 0.9, gestureElapsedSeconds: -1, initialSlide: 0, contactSlide: 0, mode: 'side', queue: null, taps: 0, lastTap: -1e9 };
    function pulse() { fig.pulse = 1; fig.last = performance.now(); kick(); }
    function nod() { fig.vp -= 5.5; pulse(); }

    var accent = [
      parseInt(accentHex.slice(0, 2), 16) / 255,
      parseInt(accentHex.slice(2, 4), 16) / 255,
      parseInt(accentHex.slice(4, 6), 16) / 255
    ];
    var renderInWorker = opts.renderInWorker !== false;
    var worker = null;
    var renderer = null;
    if (renderInWorker) {
      if (typeof root.Worker !== 'function' || typeof canvas.transferControlToOffscreen !== 'function') return null;
      try {
        worker = new root.Worker(workerUrl);
      } catch {
        return null;
      }
    } else {
      renderer = root.createGlassFigureRenderer && root.createGlassFigureRenderer(canvas, accent);
      if (!renderer) return null;
    }
    var workerInitSent = false;
    var workerReady = !renderInWorker;
    var workerTimeout = null;
    var drawInFlight = false;
    var framePending = false;
    var submittedAtMs = 0;
    var qualityProbe = null;
    var submittedPose = null;
    var renderedPose = null;

    function armWorkerTimeout() {
      clearTimeout(workerTimeout);
      workerTimeout = setTimeout(handleRenderFailure, workerTimeoutMs);
    }

    function clearWorkerTimeout() {
      clearTimeout(workerTimeout);
      workerTimeout = null;
    }

    function handleRenderFailure() {
      if (dead) return;
      destroy();
      if (opts.onContextLost) opts.onContextLost();
    }

    function listenToWorker() {
      worker.onmessage = function (event) {
        if (dead) return;
        var message = event.data;
        if (message.type === 'error') {
          handleRenderFailure();
        } else if (message.type === 'ready' && !workerReady) {
          clearWorkerTimeout();
          workerReady = true;
          kick();
        } else if (message.type === 'drawn' && drawInFlight) {
          clearWorkerTimeout();
          drawInFlight = false;
          renderedPose = submittedPose;
          if (!canRender()) {
            stop();
            return;
          }
          showFirstDraw();
          adaptWorkerQuality(Math.max(message.durationMs, performance.now() - submittedAtMs));
          if (qualityProbe) qualityProbe.needsFrame = framePending || sceneNeedsDraw;
          if (framePending || sceneNeedsDraw || qualityProbe) {
            framePending = false;
            kick();
          } else {
            stop();
          }
        }
      };
      worker.onerror = handleRenderFailure;
      worker.onmessageerror = handleRenderFailure;
    }

    function initializeWorkerRenderer() {
      if (!worker || workerInitSent || dead) return;
      workerInitSent = true;
      try {
        var offscreenCanvas = canvas.transferControlToOffscreen();
        armWorkerTimeout();
        worker.postMessage({ type: 'init', canvas: offscreenCanvas, accent: accent }, [offscreenCanvas]);
      } catch {
        // Notify asynchronously so the caller can store its figure handle before cleanup.
        clearWorkerTimeout();
        workerTimeout = setTimeout(handleRenderFailure, 0);
      }
    }

    /* ---------- sizing with adaptive resolution ---------- */
    var hasCoarsePointer = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    var hasFinePointer = window.matchMedia && matchMedia('(pointer: fine)').matches;
    var maxPixelRatio = hasFinePointer ? 1.25 : 1;
    var basePixelBudget = hasCoarsePointer ? 200000 : 360000;
    // Raising both buffer dimensions increases the ray-marched pixel count quadratically.
    var maxPixelBudget = basePixelBudget * maxPixelRatio * maxPixelRatio;
    var pixelBudget = renderInWorker ? Math.min(120000, maxPixelBudget) : maxPixelBudget;
    var renderWidth = 2, renderHeight = 2;
    var lastPixelRatio = 0;
    var rect = { left: 0, top: 0, width: 1, height: 1 }, shift = 0, shift0 = 0, zoom = 1;
    var cardRadius = 300;
    var sceneNeedsDraw = true;
    var hasDrawn = false;
    function resizeRenderBuffer() {
      var stageWidth = Math.max(rect.width, 1);
      var stageHeight = Math.max(rect.height, 1);
      var budgetScale = Math.sqrt(pixelBudget / (stageWidth * stageHeight));
      var renderScale = Math.min(window.devicePixelRatio || 1, maxPixelRatio, budgetScale);
      var width = Math.max(2, Math.floor(stageWidth * renderScale));
      var height = Math.max(2, Math.floor(stageHeight * renderScale));
      if (!renderInWorker) renderer.resize(width, height);
      if (renderWidth !== width || renderHeight !== height) {
        renderWidth = width;
        renderHeight = height;
        sceneNeedsDraw = true;
      }
    }

    function resize() {
      if (stage.hidden) return;
      var bounds = stage.getBoundingClientRect();
      var pixelRatio = window.devicePixelRatio || 1;
      if (bounds.width === rect.width && bounds.height === rect.height && pixelRatio === lastPixelRatio) return;
      rect = bounds;
      lastPixelRatio = pixelRatio;
      var stageWidth = Math.max(rect.width, 1);
      var stageHeight = Math.max(rect.height, 1);
      resizeRenderBuffer();
      sceneNeedsDraw = true;
      var widthRatio = stageWidth > 700 ? 0.2 : (opts.cardWidth || 0.44);
      var cardWidth = Math.max(130, Math.min(300, stageWidth * widthRatio));
      cardRadius = cardWidth * 3.1;
      ring.style.setProperty('--cw', cardWidth.toFixed(1) + 'px');
      ring.style.setProperty('--ch', Math.min(cardWidth * 1.42, stageHeight * 0.58).toFixed(1) + 'px');
      var aspectRatio = stageWidth / stageHeight;
      zoom = opts.zoom || (aspectRatio > 1.05 ? 1 : 1.22);
      shift0 = (opts.offsetX || 0) * aspectRatio;
      shift = shift0;
      setHint();
      kick();
    }
    function setHint() {
      var open = deck && deck.open;
      hintText.textContent = open
        ? 'Drag sideways \u00b7 swipe down to close'
        : (hasCoarsePointer ? 'Tap the head or the glasses' : 'Click the head or the glasses');
    }
    resize();
    on(window, 'resize', resize);
    if (window.ResizeObserver) { var ro = new ResizeObserver(resize); ro.observe(stage); observers.push(ro); }

    /* ---------- pointer / touch: the head looks toward it ---------- */
    /* ---------- glasses: where they are on screen, and the push-up gesture ---------- */
    var gestureDurationSeconds = 1.25;
    function glassesAt(bounds) {
      // Match the last rendered pose when the worker is still drawing a newer frame.
      var pose = renderedPose || fig;
      var poseZoom = renderedPose ? renderedPose.zoom : zoom;
      var poseShift = renderedPose ? renderedPose.shift : shift;
      var s = pose.slide, lx = 0, ly = -0.05 * s + 0.55, lz = 0.47 + 0.022 * s + 0.02;
      var cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch), cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw);
      var y1 = ly * cp + lz * sp, z1 = -ly * sp + lz * cp;
      var x2 = lx * cy + z1 * sy, z2 = -lx * sy + z1 * cy;
      var px = x2, py = y1 - 0.55, pz = z2 - 0.02;
      var r = bounds || stage.getBoundingClientRect();
      var k = 2.2 * poseZoom / (3.4 - pz), half = r.height / 2;
      return { x: r.left + r.width / 2 + (px * k + poseShift) * half, y: r.top + half - (py + 0.42) * k * half, u: k * half };
    }
    function figurePartAt(cx, cy, bounds) {
      var g = glassesAt(bounds);
      if (Math.abs(cx - g.x) < 0.31 * g.u && Math.abs(cy - g.y) < 0.13 * g.u) return 'glasses';
      if (Math.hypot(cx - g.x, cy - (g.y - 0.12 * g.u)) < 0.5 * g.u) return 'head';
      return null;
    }
    var TAPWIN = 4500;                                // taps closer together than this count as "in a row"
    function pushGlasses(now) {
      fig.taps = (now - fig.lastTap < TAPWIN) ? fig.taps + 1 : 1; fig.lastTap = now;
      var mode = fig.taps >= 3 ? 'mid' : 'side';      // 3+ taps in a row: middle finger on the bridge
      if (fig.gestureElapsedSeconds < 0) startGesture(mode); else if (mode === 'mid') fig.queue = mode;
    }
    function startGesture(mode) {
      initializeWorkerRenderer();
      fig.gestureElapsedSeconds = 0;
      fig.mode = mode;
      fig.initialSlide = fig.slide;
      fig.contactSlide = Math.max(fig.slide, 0.6);
      fig.queue = null;
      kick();
    }
    function ease(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
    function add(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function nrm(a) { var n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; }
    function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function bend(base, tip, L, out) {                // middle joint of a two-bone finger reaching for `tip`
      var m = [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2];
      var d = Math.hypot(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]);
      var h = d < L ? Math.sqrt(L * L / 4 - d * d / 4) : 0;
      return add(m, nrm(out), h);
    }
    var SH = [0.79, -1.3, -0.06], L1 = 0.84, L2 = 0.8;
    var HS = 1.4;                                     // hand size
    var FK = [0, 0.165, 0.175, 0.165, 0.15].map(function (v) { return v * HS; }), FO = [0, 0.045, 0.015, -0.015, -0.043].map(function (v) { return v * HS; }), FLEN = [0, 0.15, 0.165, 0.15, 0.12].map(function (v) { return v * HS; });
    // Hand = wrist W, finger direction f, palm normal n. 20 joints: for thumb + 4 fingers: palm start, knuckle, middle joint, tip.
    function buildHand(W, f, n, spec) {
      f = nrm(f); n = nrm(add(n, f, -dot(n, f))); var sd = cross(n, f), out = [], i;
      var tb = add(add(add(W, sd, 0.075 * HS), f, 0.07 * HS), n, 0.02 * HS), tmid, ttip;
      if (spec.to[0]) { ttip = spec.to[0]; tmid = bend(tb, ttip, 0.135 * HS, add(sd, n, -0.6)); }
      else if (spec.thumb === 'fold') {
        tmid = add(tb, nrm(add(add([0, 0, 0], f, 0.55), n, 0.85)), 0.075 * HS);
        ttip = add(tmid, nrm(add(add(add([0, 0, 0], sd, -0.85), f, 0.25), n, 0.3)), 0.06 * HS);
      } else {
        tmid = add(tb, nrm(add(add(add([0, 0, 0], f, 0.55), sd, 0.65), n, 0.3)), 0.075 * HS);
        ttip = add(tmid, nrm(add(add(add([0, 0, 0], f, 0.7), sd, 0.35), n, 0.45)), 0.06 * HS);
      }
      out.push(add(add(W, sd, 0.03 * HS), f, 0.02 * HS), tb, tmid, ttip);
      for (i = 1; i <= 4; i++) {
        var ms = add(add(W, sd, FO[i] * 0.55), f, 0.02 * HS), base = add(add(W, f, FK[i]), sd, FO[i]), mid, tip;
        if (spec.to[i]) { tip = spec.to[i]; mid = bend(base, tip, FLEN[i], add([0, 0, 0], n, -1)); }
        else {
          var c = spec.curl[i], a1 = c * 1.45, a2 = a1 + c * 1.7;
          mid = add(base, add(add([0, 0, 0], f, Math.cos(a1)), n, Math.sin(a1)), FLEN[i] * 0.55);
          tip = add(mid, add(add([0, 0, 0], f, Math.cos(a2)), n, Math.sin(a2)), FLEN[i] * 0.45);
        }
        out.push(ms, base, mid, tip);
      }
      return { W: W, pts: out, c: add(W, f, 0.17 * HS) };
    }
    function handFor(mode, slide) {
      var gy = -0.05 * slide, gz = 0.022 * slide;
      if (mode === 'side') {                          // thumb and index pinch the outer corner of the frame
        return buildHand([0.275 + 0.15 * HS, -0.01 + gy - 0.215 * HS, 0.42 + gz + 0.08 * HS], [-0.3, 0.93, -0.08], [0, 0, 1],
          { to: [[0.275, -0.072 + gy, 0.425 + gz], [0.275, 0.055 + gy, 0.42 + gz]], curl: [0, 0, 0.25, 0.38, 0.5] });
      }
      if (mode === 'mid') {                           // middle finger alone on the bridge, the rest in a fist
        var T = [0, 0.035 + gy, 0.5 + gz], fd = nrm([-0.25, 0.9, -0.36]);
        return buildHand(add(T, fd, -0.335 * HS), fd, [0, -0.38, -0.92],
          { to: [null, null, T], curl: [0, 1, 0, 1, 1], thumb: 'fold' });
      }
      return buildHand([SH[0] + 0.1, SH[1] - 1.62, SH[2] + 0.04], [0.03, -1, 0.06], [-1, 0, 0.15],
        { to: [], curl: [0, 0.25, 0.3, 0.35, 0.4] });
    }
    var handBuf = new Float32Array(60);
    function armPose(k, mode, slide) {                // k: 0 = arm down, 1 = hand on the glasses
      var A = handFor('rest', slide), B = handFor(mode, slide), i, j;
      var sw = Math.sin(k * Math.PI) * 0.22;          // swing forward so the arm clears the chest
      for (i = 0; i < 20; i++) for (j = 0; j < 3; j++) handBuf[i * 3 + j] = A.pts[i][j] + (B.pts[i][j] - A.pts[i][j]) * k + (j === 2 ? sw : 0);
      var W = [0, 0, 0], C = [0, 0, 0];
      for (j = 0; j < 3; j++) { W[j] = A.W[j] + (B.W[j] - A.W[j]) * k; C[j] = A.c[j] + (B.c[j] - A.c[j]) * k; }
      W[2] += sw; C[2] += sw;
      var d = [W[0] - SH[0], W[1] - SH[1], W[2] - SH[2]], n = Math.hypot(d[0], d[1], d[2]);
      var len = Math.min(n, L1 + L2 - 0.002); d = [d[0] / n, d[1] / n, d[2] / n];
      var a = (L1 * L1 - L2 * L2 + len * len) / (2 * len), h = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
      var pole = [0.85, -0.5, -0.1], dp = dot(pole, d);
      pole = nrm([pole[0] - d[0] * dp, pole[1] - d[1] * dp, pole[2] - d[2] * dp]);
      var E = [SH[0] + d[0] * a + pole[0] * h, SH[1] + d[1] * a + pole[1] * h, SH[2] + d[2] * a + pole[2] * h];
      return { E: E, W: W, C: C };
    }
    var restPoseUploaded = false;
    var currentArmPose = null;

    /* ---------- memory cards ---------- */
    var deck = {
      open: !!opts.startOpen, progress: opts.startOpen ? 1 : 0, rotation: 0,
      angularVelocity: 0, pull: 0, els: [], was: null
    };
    function setCards(list) {                         // [{ label, title, lines: [..] }]
      ring.textContent = ''; deck.els = [];
      (list || []).forEach(function (m) {
        var el = document.createElement('div'); el.className = 'gf-card';
        var sm = document.createElement('small'); sm.textContent = m.label || '';
        var bb = document.createElement('b'); bb.textContent = m.title || '';
        var ul = document.createElement('ul');
        (m.lines || []).slice(0, 4).forEach(function (t) { var li = document.createElement('li'); li.textContent = t; ul.appendChild(li); });
        el.appendChild(sm); el.appendChild(bb); el.appendChild(ul); ring.appendChild(el); deck.els.push(el);
      });
      if (deck.open) kick();
    }
    function setDeckOpen(open) {
      if (deck.open === open) return;
      cancelPress();
      deck.open = open;
      if (open) deck.pull = 0;
      kick();
    }
    setCards(opts.cards || SAMPLE_CARDS);
    function updateCards(elapsedSeconds) {
      if (!deck.open && deck.progress === 0 && deck.was === false) return;
      var count = deck.els.length;
      var target = deck.open && count ? 1 : 0;
      if (reduce || !count) deck.progress = target;
      else {
        var durationSeconds = deck.open ? 0.32 : 0.20;
        var step = elapsedSeconds / durationSeconds;
        deck.progress += Math.max(-step, Math.min(step, target - deck.progress));
      }
      shift = shift0 * (1 - ease(deck.progress));
      if (deck.was !== deck.open) {
        deck.was = deck.open;
        stage.classList.toggle('gf-open', deck.open);
        setHint();
        if (deck.open) hint.classList.remove('is-used');
        if (opts.onToggle) opts.onToggle(deck.open);
      }
      var filter = target && blurMax ? 'blur(' + blurMax + 'px)' : '';
      if (canvas.style.filter !== filter) canvas.style.filter = filter;
      if (ring.hidden !== (deck.progress === 0)) ring.hidden = deck.progress === 0;
      if (ring.hidden) return;

      if (!press) {
        var decay = Math.exp(-elapsedSeconds * 8);
        deck.rotation += deck.angularVelocity * (1 - decay) / 8;
        deck.angularVelocity *= decay;
        if (Math.abs(deck.angularVelocity) < 0.02) deck.angularVelocity = 0;
        deck.pull *= Math.exp(-elapsedSeconds * 16);
        if (deck.pull < 0.5) deck.pull = 0;
      }
      var spacing = Math.min(1.07 / 3.1, 2 * Math.PI / count);
      var span = Math.max(count * spacing, 3.2);
      for (var index = 0; index < count; index++) {
        var angle = index * spacing + deck.rotation;
        angle -= span * Math.round(angle / span);
        var visibility = Math.max(0, Math.min(1, (Math.cos(angle) - 0.12) / 0.3));
        var stagger = Math.min(0.16, Math.abs(angle) * 0.12);
        var progress = Math.max(0, (deck.progress - stagger) / (1 - stagger));
        var remaining = Math.pow(1 - progress, 3);
        var lift = remaining * 46 + deck.pull * 0.85;
        var degrees = (angle + remaining * 0.12 * Math.sign(angle)) * 180 / Math.PI;
        var tile = deck.els[index];
        tile.style.opacity = (visibility * (1 - remaining)).toFixed(3);
        tile.style.transform = 'translate(-50%,-50%) translateY(' + lift.toFixed(2) + 'px) translateZ(' +
          (-cardRadius) + 'px) rotateY(' + degrees.toFixed(2) + 'deg) translateZ(' + cardRadius + 'px)';
      }
    }

    function aim(cx, cy, bounds) {
      if (dead || !visible || document.hidden) return;
      if (fig.gestureElapsedSeconds >= 0) {
        // A gesture may have paused behind the cards without a visibility event.
        kick();
        return;
      }
      initializeWorkerRenderer();
      var r = bounds || stage.getBoundingClientRect();
      var hx = r.left + r.width / 2 + shift * r.height / 2;
      var hy = r.top + r.height * (1 - 0.304 * zoom) / 2;
      var nx = (cx - hx) / (Math.max(window.innerWidth, 320) * 0.5);
      var ny = (cy - hy) / (Math.max(window.innerHeight, 320) * 0.5);
      fig.ty = Math.max(-1, Math.min(1, nx)) * 0.85;
      fig.tp = -Math.max(-1, Math.min(1, ny)) * 0.5;
      fig.last = performance.now();
      kick();
      if (!fig.used) { fig.used = true; hint.classList.add('is-used'); }
    }
    function followPointer(event) {
      if (deck.open || !visible || document.hidden || stage.hidden || event.pointerType === 'touch') return;
      var bounds = stage.getBoundingClientRect();
      aim(event.clientX, event.clientY, bounds);
      stage.style.cursor = figurePartAt(event.clientX, event.clientY, bounds) ? 'pointer' : '';
    }
    on(stage, 'pointermove', followPointer, { passive: true });
    if (opts.poster) on(opts.poster, 'pointermove', followPointer, { passive: true });
    var press = null;
    var pendingHeadTapTarget = null;
    function clearPress() {
      var previous = press;
      press = null;
      if (previous && stage.hasPointerCapture(previous.pointerId)) stage.releasePointerCapture(previous.pointerId);
    }
    function cancelPress() {
      pendingHeadTapTarget = null;
      clearPress();
      deck.angularVelocity = 0;
      if (deck.pull) kick();
    }
    on(window, 'pointerdown', function (e) {
      if (!e.isPrimary || e.button !== 0 || (press && press.pointerId !== e.pointerId)) return;
      pendingHeadTapTarget = null;
      if (!stage.contains(e.target) || e.target.closest('button, a, input, textarea, select')) return;
      press = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: 0, axis: null, vy: 0, t: performance.now() };
      if (deck.open) deck.angularVelocity = 0;
      // Wait for touch release so scrolling does not start a one-second head turn.
      else if (e.pointerType !== 'touch') aim(e.clientX, e.clientY);
    }, { passive: true });
    on(window, 'pointermove', function (e) {
      if (!press || e.pointerId !== press.pointerId) return;
      if (e.pointerType !== 'touch' && !(e.buttons & 1)) { cancelPress(); return; }
      var totalX = e.clientX - press.x;
      var totalY = e.clientY - press.y;
      press.moved = Math.max(press.moved, Math.hypot(totalX, totalY));
      if (!deck.open) return;
      var now = performance.now();
      var dx = e.clientX - press.lx;
      var dy = e.clientY - press.ly;
      var elapsedMs = Math.max(1, now - press.t);
      press.vy = press.vy * 0.5 + dy / elapsedMs * 0.5;
      press.t = now;
      press.lx = e.clientX;
      press.ly = e.clientY;
      if (!press.axis && press.moved > 8) {
        dx = totalX;
        press.axis = Math.abs(totalY) > Math.abs(totalX) ? 'y' : 'x';
        // Capture after the drag threshold so a plain click still targets the card.
        if (e.pointerType !== 'touch') stage.setPointerCapture(e.pointerId);
      }
      if (press.axis === 'x') {
        var rotationDelta = dx / cardRadius;
        deck.rotation += rotationDelta;
        if (e.pointerType === 'touch' && !reduce) {
          var speed = Math.max(-4, Math.min(4, rotationDelta * 1000 / elapsedMs));
          deck.angularVelocity += (speed - deck.angularVelocity) * (1 - Math.exp(-elapsedMs / 40));
        }
      }
      kick();
      if (press.axis === 'y') deck.pull = Math.max(0, e.clientY - press.y);                            // downward: cards follow the finger
    }, { passive: true });
    on(window, 'pointerup', function (e) {
      if (!press || e.pointerId !== press.pointerId) return;
      if (e.button !== 0) { cancelPress(); return; }
      var endedPress = press;
      clearPress();
      if (endedPress.axis) {
        if (reduce || performance.now() - endedPress.t > 80) deck.angularVelocity = 0;
        kick();
      }
      if (endedPress.axis === 'y' && deck.open && (deck.pull > 90 || (endedPress.vy > 0.8 && deck.pull > 30))) {
        setDeckOpen(false);
        return;
      }
      var releaseDistance = Math.hypot(e.clientX - endedPress.x, e.clientY - endedPress.y);
      if (endedPress.moved > 8 || releaseDistance > 8 || !stage.contains(e.target)) return;
      var tappedCard = deck.open && e.target.closest('.gf-card');
      if (tappedCard) {
        if (opts.onCardClick) opts.onCardClick(deck.els.indexOf(tappedCard));
        return;
      }
      if (deck.open) return;
      if (e.pointerType === 'touch') aim(e.clientX, e.clientY);
      var tappedPart = figurePartAt(e.clientX, e.clientY);
      if (tappedPart === 'glasses') {
        pushGlasses(performance.now());
        if (opts.onGlassesTap) opts.onGlassesTap();
        return;
      }
      if (tappedPart === 'head') {
        if (opts.onHeadTap) pendingHeadTapTarget = e.target;
        else setDeckOpen(true);
      }
      pulse();
    }, { passive: true });
    if (opts.onHeadTap) on(stage, 'click', function (event) {
      // Wait for the native click so it cannot land on a newly opened card.
      var tappedHead = pendingHeadTapTarget === event.target;
      pendingHeadTapTarget = null;
      if (tappedHead) opts.onHeadTap();
    });
    function cancelMatchingPress(e) {
      if (press && e.pointerId === press.pointerId) cancelPress();
    }
    on(window, 'pointercancel', cancelMatchingPress, { passive: true });
    on(stage, 'lostpointercapture', cancelMatchingPress, { passive: true });
    on(window, 'blur', cancelPress);
    on(window, 'keydown', function (e) { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setDeckOpen(false); });

    /* ---------- loop ---------- */
    var visible = !window.IntersectionObserver, running = false, raf = 0;
    var supportedFps = renderInWorker || reduce ? 30 : 60;
    var workerDrawCount = 0;
    var canIncreaseWorkerQuality = true;
    var scheduledFps = 0;
    var lastDrawMs = null;
    var nextDrawMs = 0;
    var sampleFrames = 0;
    var sampleDurationMs = 0;
    var retry60FpsAtMs = 0;
    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      running = false;
      framePending = false;
      qualityProbe = null;
      lastDrawMs = null;
      scheduledFps = 0;
    }
    function canRender() {
      return !dead && visible && !document.hidden && !stage.hidden;
    }
    function syncVisibility() {
      if (!canRender()) { cancelPress(); stop(); }
      else kick();
    }
    if (window.IntersectionObserver) { var io = new IntersectionObserver(function (en) { visible = en[0].isIntersecting; syncVisibility(); }); io.observe(stage); observers.push(io); }
    on(document, 'visibilitychange', syncVisibility);
    on(canvas, 'webglcontextlost', handleRenderFailure);
    function kick() {
      if (!canRender() || !workerReady) return;
      if (running) {
        if (qualityProbe) qualityProbe.needsFrame = true;
        return;
      }
      if (drawInFlight) {
        framePending = true;
        return;
      }
      running = true;
      raf = requestAnimationFrame(frame);
    }

    function showFirstDraw() {
      if (hasDrawn) return;
      hasDrawn = true;
      if (opts.onFirstDraw) opts.onFirstDraw();
    }

    function lowerWorkerQuality(durationMs) {
      var previousBudget = pixelBudget;
      if (durationMs > 50 || supportedFps === 15) {
        pixelBudget = Math.max(60000, Math.floor(pixelBudget * 0.65));
      }
      supportedFps = supportedFps === 60 ? 30 : 15;
      if (pixelBudget !== previousBudget) resizeRenderBuffer();
    }

    function adaptWorkerQuality(durationMs) {
      workerDrawCount++;
      if (!Number.isFinite(durationMs) || durationMs < 0) return;
      if (durationMs > (1000 / supportedFps) * 1.25) {
        // 첫 렌더링에는 일시적인 셰이더 준비 시간이 포함될 수 있습니다.
        if (workerDrawCount > 1) canIncreaseWorkerQuality = false;
        lowerWorkerQuality(durationMs);
      } else if (canIncreaseWorkerQuality && durationMs < 12 &&
        (pixelBudget < maxPixelBudget || (!reduce && supportedFps < 60))) {
        // Worker의 완료 시간과 별개로 화면 합성까지 느릴 수 있습니다.
        qualityProbe = { acknowledgedAtMs: performance.now(), needsFrame: false };
      }
    }

    function settleWorkerQualityProbe() {
      var probe = qualityProbe;
      qualityProbe = null;
      var frameDelayMs = performance.now() - probe.acknowledgedAtMs;
      if (frameDelayMs > 50) {
        if (workerDrawCount > 1 || frameDelayMs > 150) canIncreaseWorkerQuality = false;
        lowerWorkerQuality(frameDelayMs);
      } else if (pixelBudget < maxPixelBudget) {
        pixelBudget = Math.min(maxPixelBudget, pixelBudget * 2);
        resizeRenderBuffer();
      } else if (!reduce) {
        supportedFps = 60;
      }
      return probe.needsFrame || sceneNeedsDraw;
    }

    function adaptToFrameTime(now, elapsedMs, intervalMs) {
      // One stalled browser callback should not lower quality for a whole scene.
      sampleDurationMs += Math.min(elapsedMs, intervalMs * 3);
      sampleFrames++;
      if (sampleFrames < 24) return;
      var averageFrameMs = sampleDurationMs / sampleFrames;
      sampleFrames = 0;
      sampleDurationMs = 0;

      if (averageFrameMs > intervalMs * 1.25) {
        retry60FpsAtMs = now + 10000;
        if (scheduledFps === 60) {
          supportedFps = 30;
        } else if (pixelBudget > 90000) {
          pixelBudget = Math.max(90000, Math.floor(pixelBudget * 0.7));
          resizeRenderBuffer();
        }
      } else if (!reduce && supportedFps === 30 && now >= retry60FpsAtMs && averageFrameMs < intervalMs * 1.1) {
        supportedFps = 60;
      }
    }

    function frame(now) {
      if (!canRender()) { stop(); return; }
      if (qualityProbe && !settleWorkerQualityProbe()) { stop(); return; }
      var hasPersonalCards = deck.els.length > 0 && (deck.open || deck.progress > 0);
      var targetFps = !renderInWorker && hasPersonalCards && !reduce ? 60 : supportedFps;
      var intervalMs = 1000 / targetFps;
      if (scheduledFps !== targetFps) {
        scheduledFps = targetFps;
        nextDrawMs = lastDrawMs === null ? now : lastDrawMs + intervalMs;
        sampleFrames = 0;
        sampleDurationMs = 0;
      }
      if (now + 0.5 < nextDrawMs) {
        raf = requestAnimationFrame(frame);
        return;
      }
      // Keep deadlines on the target cadence even when display refreshes don't divide evenly.
      var intervalsDue = 1 + Math.floor((now + 0.5 - nextDrawMs) / intervalMs);
      nextDrawMs += intervalsDue * intervalMs;
      var elapsedMs = lastDrawMs === null ? intervalMs : now - lastDrawMs;
      var dt = Math.min(elapsedMs / 1000, 0.05);
      var gestureDt = renderInWorker ? Math.min(elapsedMs / 1000, gestureDurationSeconds) : dt;
      lastDrawMs = now;
      var time = now / 1000;
      var previousShift = shift;
      updateCards(elapsedMs / 1000);
      var deckInTransition = hasPersonalCards && deck.progress !== (deck.open ? 1 : 0);
      var cardsMoving = deckInTransition || (deck.open && (press ? now - press.t < 80 : deck.angularVelocity !== 0 || deck.pull !== 0));
      // The cards are DOM layers. Only re-render the figure behind them if its image has changed.
      if (hasPersonalCards && !sceneNeedsDraw && shift === previousShift && fig.gestureElapsedSeconds < 0) {
        if (cardsMoving) raf = requestAnimationFrame(frame);
        else stop();
        return;
      }

      // glasses slip down slowly; the gesture pushes them back up
      var hand = 0;
      if (fig.gestureElapsedSeconds >= 0) {
        fig.gestureElapsedSeconds += gestureDt;
        var progress = fig.gestureElapsedSeconds / gestureDurationSeconds;
        if (progress < 0.34) {
          hand = ease(progress / 0.34);
          fig.slide = fig.initialSlide + (fig.contactSlide - fig.initialSlide) * hand;
        } else if (progress < 0.56) {
          hand = 1;
          fig.slide = fig.contactSlide * (1 - ease((progress - 0.34) / 0.22));
        } else if (progress < 0.68) {
          hand = 1;
          var settleProgress = (progress - 0.56) / 0.12;
          fig.slide = reduce ? 0 : -0.10 * Math.sin(settleProgress * Math.PI);
        } else {
          fig.slide = 0;
          hand = 1 - ease((progress - 0.68) / 0.32);
        }
        if (progress < 0.75) {
          fig.ty = 0;
          fig.tp = -0.03;
          fig.last = now;
        }
        if (progress >= 1) {
          fig.gestureElapsedSeconds = -1;
          if (fig.queue) startGesture(fig.queue);
        }
      } else if (fig.slide < 1) fig.slide = Math.min(1, fig.slide + gestureDt / 18);
      if (hand > 0 || !restPoseUploaded) {
        var pose = armPose(hand, fig.mode, fig.slide);
        currentArmPose = { E: pose.E, W: pose.W, C: pose.C, joints: handBuf };
        restPoseUploaded = hand === 0;
      }
      // spring toward target (slight overshoot feels alive)
      var stiffness = 92;
      var damping = 15;
      fig.vy += ((fig.ty - fig.yaw) * stiffness - fig.vy * damping) * dt;
      fig.yaw += fig.vy * dt;
      fig.vp += ((fig.tp - fig.pitch) * stiffness - fig.vp * damping) * dt;
      fig.pitch += fig.vp * dt;
      fig.pulse *= Math.exp(-dt * 2.2);

      var renderFrame = {
        width: renderWidth, height: renderHeight, time: time,
        yaw: fig.yaw, pitch: fig.pitch, shift: shift, zoom: zoom,
        pulse: fig.pulse + (reduce ? 0 : 0.12 + 0.12 * Math.sin(time * 1.6)),
        breath: reduce ? 0 : Math.sin(time * 1.25) * 0.012,
        slide: fig.slide, hand: hand, armPose: currentArmPose
      };

      sceneNeedsDraw = false;
      var readingPreview = deck.open && !deck.els.length;
      var shouldContinue = !readingPreview && (cardsMoving || fig.gestureElapsedSeconds >= 0 || now - fig.last < 1000);
      if (renderInWorker) {
        // postMessage snapshots the arrays before another gesture frame can mutate them.
        submittedPose = { yaw: fig.yaw, pitch: fig.pitch, slide: fig.slide, shift: shift, zoom: zoom };
        running = false;
        raf = 0;
        drawInFlight = true;
        submittedAtMs = performance.now();
        framePending = shouldContinue;
        armWorkerTimeout();
        try {
          worker.postMessage({ type: 'draw', frame: renderFrame });
        } catch {
          handleRenderFailure();
        }
      } else {
        renderer.draw(renderFrame);
        showFirstDraw();
        if (!hasPersonalCards) adaptToFrameTime(now, elapsedMs, intervalMs);
        if (shouldContinue) raf = requestAnimationFrame(frame);
        else stop();
      }
    }
    if (renderInWorker) {
      listenToWorker();
      // Load the worker scripts early. With a poster, defer WebGL until the first interaction.
      if (!opts.poster) initializeWorkerRenderer();
    }
    kick();

    function destroy() {
      if (dead) return;
      dead = true;
      clearPress();
      stop();
      listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
      observers.forEach(function (o) { o.disconnect(); });
      if (worker) {
        clearWorkerTimeout();
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        worker.terminate();
        worker = null;
      } else if (renderer) {
        renderer.destroy();
      }
      stage.textContent = '';
      stage.classList.remove('gf-root', 'gf-open');
      stage.style.cursor = '';
    }

    return {
      open: function () { setDeckOpen(true); },
      close: function () { setDeckOpen(false); },
      isOpen: function () { return deck.open; },
      setCards: setCards,
      tapGlasses: pushGlasses,
      tapBackground: function (clientX, clientY) {
        aim(clientX, clientY);
        pulse();
      },
      pushGlasses: function (mode) { if (fig.gestureElapsedSeconds < 0) startGesture(mode === 'middle' ? 'mid' : 'side'); },
      nod: nod,
      pulse: pulse,
      destroy: destroy
    };
  }

  root.mountGlassFigure = mountGlassFigure;
  if (typeof module === 'object' && module.exports) module.exports = mountGlassFigure;
})(typeof window !== 'undefined' ? window : this);
