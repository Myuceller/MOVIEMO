import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";
import sharp from "sharp";

const source = readFileSync(new URL("../public/glass-figure/glass-figure.js", import.meta.url), "utf8");
const rendererSource = readFileSync(new URL("../public/glass-figure/glass-figure-renderer.js", import.meta.url), "utf8");
const workerSource = readFileSync(new URL("../public/glass-figure/glass-figure-worker.js", import.meta.url), "utf8");
type Handler = (event: Record<string, unknown>) => void;
class EventTargetStub {
  listeners = new Map<string, Set<Handler>>();
  addEventListener(type: string, handler: Handler) {
    const handlers = this.listeners.get(type) ?? new Set<Handler>();
    handlers.add(handler); this.listeners.set(type, handlers);
  }
  removeEventListener(type: string, handler: Handler) { this.listeners.get(type)?.delete(handler); }
  emit(type: string, event: Record<string, unknown> = {}) { this.listeners.get(type)?.forEach(handler => handler(event)); }
}

type RenderMessage = {
  type: string;
  canvas?: object;
  frame?: { width: number; height: number; time: number; hand: number; slide: number; yaw: number };
};

function renderer({
  coarse = false, reducedMotion = false, failShader = false, stageWidth = 1280, stageHeight = 640,
  devicePixelRatio = 2, renderInWorker = false, workerAvailable = true, withPoster = false,
} = {}, onHeadTap?: () => void) {
  let now = 0, sequence = 0, draws = 0, released = 0, deletedBuffers = 0, deletedPrograms = 0, deletedShaders = 0;
  let contextRequests = 0, canvasTransfers = 0, firstDraws = 0, contextLosses = 0, finishes = 0;
  const frames = new Map<number, (time: number) => void>();
  const timers = new Map<number, { callback: () => void; due: number }>();
  const shaderValues = new Map<string, number>();
  const handPoseUploads: number[][] = [];
  const gl = new Proxy({
    getProgramParameter: () => !failShader,
    getUniformLocation: (_program: object, name: string) => name,
    uniform1f: (name: string, value: number) => shaderValues.set(name, value),
    uniform3fv(name: string, values: Float32Array) {
      if (name === "uH[0]") handPoseUploads.push(Array.from(values));
    },
    createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}),
    getExtension: () => ({ loseContext: () => { released++; } }),
    drawArrays: () => { draws++; },
    deleteBuffer: () => { deletedBuffers++; },
    deleteProgram: () => { deletedPrograms++; },
    deleteShader: () => { deletedShaders++; },
    finish: () => { finishes++; },
  }, { get: (target, property) => Reflect.get(target, property) ?? (() => undefined) });
  class WorkerStub extends EventTargetStub {
    sent: RenderMessage[] = [];
    transferred: (object[] | undefined)[] = [];
    onmessage: Handler | null = null;
    onerror: Handler | null = null;
    onmessageerror: Handler | null = null;
    terminated = false;
    constructor(public url: string | URL) {
      super();
      workers.push(this);
    }
    postMessage(message: RenderMessage, transfer?: object[]) {
      this.sent.push(structuredClone(message));
      this.transferred.push(transfer);
    }
    receive(message: Record<string, unknown>) {
      const event = { data: message };
      this.emit("message", event);
      this.onmessage?.(event);
    }
    terminate() { this.terminated = true; }
  }
  const workers: WorkerStub[] = [];
  class ElementStub extends EventTargetStub {
    children: ElementStub[] = [];
    width = 0; height = 0; hidden = false; className = "";
    clientWidth = stageWidth;
    style = { setProperty() {}, cursor: "", opacity: "", transform: "" };
    classList = { add() {}, remove() {}, toggle() {} };
    capturedPointer: number | null = null;
    setPointerCapture(pointerId: number) { this.capturedPointer = pointerId; }
    hasPointerCapture(pointerId: number) { return this.capturedPointer === pointerId; }
    releasePointerCapture() { this.capturedPointer = null; }
    closest() { return null; }
    appendChild(child: ElementStub) { this.children.push(child); return child; }
    get lastChild() { return this.children.at(-1); }
    set innerHTML(_value: string) { this.children = [new ElementStub()]; }
    set textContent(_value: string) { this.children = []; }
    setAttribute() {}
    getContext() { contextRequests++; return gl; }
    transferControlToOffscreen() {
      canvasTransfers++;
      return { width: this.width, height: this.height };
    }
    getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: stageHeight }; }
    contains(target: ElementStub): boolean { return target === this || this.children.some(child => child.contains(target)); }
  }
  const stage = new ElementStub();
  const poster = new ElementStub();
  const document = Object.assign(new EventTargetStub(), {
    hidden: false, head: new ElementStub(), createElement: () => new ElementStub(), getElementById: () => null, querySelector: () => null,
    currentScript: { src: "https://example.test/glass-figure/glass-figure.js" },
    baseURI: "https://example.test/app",
  });
  const observers: { callback: (entries: { isIntersecting: boolean }[]) => void; disconnected: boolean }[] = [];
  class IntersectionObserverStub {
    disconnected = false;
    constructor(public callback: (entries: { isIntersecting: boolean }[]) => void) { observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; }
  }
  const window = Object.assign(new EventTargetStub(), {
    devicePixelRatio, innerWidth: 1440, innerHeight: 900,
    matchMedia(query: string) {
      if (query === "(prefers-reduced-motion: reduce)") return { matches: reducedMotion };
      return { matches: query === (coarse ? "(pointer: coarse)" : "(pointer: fine)") };
    },
    IntersectionObserver: IntersectionObserverStub,
    Worker: workerAvailable ? WorkerStub : undefined,
    location: { href: document.baseURI },
  });
  const testModule = { exports: {} as unknown };
  const context = createContext({
    window, document, module: testModule, IntersectionObserver: IntersectionObserverStub,
    Worker: window.Worker, URL,
    matchMedia: window.matchMedia, performance: { now: () => now },
    requestAnimationFrame: (callback: (time: number) => void) => { frames.set(++sequence, callback); return sequence; },
    cancelAnimationFrame: (id: number) => frames.delete(id),
    setTimeout: (callback: () => void, delayMs: number) => {
      const id = ++sequence;
      timers.set(id, { callback, due: now + delayMs });
      return id;
    },
    clearTimeout: (id: number) => timers.delete(id),
    console: { error() {} },
  });
  runInContext(rendererSource, context);
  runInContext(source, context);
  const mount = testModule.exports as (stage: ElementStub, options: object) => {
    setCards(cards: { label: string; title: string; lines: string[] }[]): void;
    tapBackground(clientX: number, clientY: number): void;
    tapGlasses(timeMs: number): void;
    open(): void; close(): void; destroy(): void; isOpen(): boolean; pushGlasses(mode: "side" | "middle"): void;
  } | null;
  const toggles: boolean[] = [];
  const handle = mount(stage, {
    ...(renderInWorker ? {} : { renderInWorker: false }),
    poster: withPoster ? poster : undefined,
    cards: [], onHeadTap, onToggle: (open: boolean) => toggles.push(open),
    onFirstDraw: () => { firstDraws++; },
    onContextLost: () => { contextLosses++; },
  });
  const canvas = stage.children[0];
  return {
    handle, stage, canvas, poster, cardRow: stage.children[1], document, window, observers, toggles, shaderValues, handPoseUploads,
    moveOverFigure() { stage.emit("pointermove", { pointerType: "mouse", clientX: 660, clientY: 240 }); },
    visible(value: boolean) { observers[0].callback([{ isIntersecting: value }]); },
    workers,
    tick(time: number) {
      now = time;
      for (const [id, timer] of timers) {
        if (timer.due <= now) {
          timers.delete(id);
          timer.callback();
        }
      }
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach(callback => callback(time));
    },
    stats: () => ({ draws, pending: frames.size, released, deletedBuffers, deletedPrograms, deletedShaders }),
    initialization: () => ({ contextRequests, canvasTransfers, firstDraws, contextLosses, finishes, timers: timers.size }),
    workerDraws: () => workers.flatMap(worker => worker.sent.filter(message => message.type === "draw")),
  };
}

test("발견 화면의 모바일 첫 이미지는 800px 해상도를 유지하고 14KiB를 넘지 않는다", async () => {
  const portrait = readFileSync(new URL("../public/glass-figure/resting-portrait.webp", import.meta.url));
  const { width, height, format } = await sharp(portrait).metadata();
  assert.deepEqual({ width, height, format }, { width: 800, height: 800, format: "webp" });
  assert.ok(portrait.byteLength <= 14 * 1024, `Mobile portrait is ${portrait.byteLength} bytes`);
});

test("tapping the 3D head opens the app's cards once or the standalone demo deck", () => {
  let openedCards = 0;
  const app = renderer({}, () => { openedCards += 1; });
  const demo = renderer();
  for (const figure of [app, demo]) {
    figure.visible(true);
    figure.tick(0);
    const tap = { target: figure.canvas, isPrimary: true, pointerId: 1, pointerType: "touch", button: 0, clientX: 640, clientY: 165 };
    figure.window.emit("pointerdown", { ...tap, buttons: 1 });
    figure.window.emit("pointerup", { ...tap, buttons: 0 });
  }
  assert.equal(openedCards, 0, "the pending native click must not land on the newly opened deck");
  app.stage.emit("click", { target: app.canvas });
  app.stage.emit("click", { target: app.canvas });
  assert.equal(openedCards, 1);
  assert.equal(app.handle!.isOpen(), false);
  assert.equal(demo.handle!.isOpen(), true);
  app.handle!.destroy();
  demo.handle!.destroy();
});

test("캐릭터의 배경과 몸통은 카드를 열지 않고, 안경을 누르면 손으로 올린다", () => {
  let openedCards = 0;
  const figure = renderer({}, () => { openedCards += 1; });
  figure.visible(true);
  figure.tick(0);
  function tap(x: number, y: number) {
    const event = {
      target: figure.canvas, isPrimary: true, pointerId: 1, pointerType: "touch",
      button: 0, clientX: x, clientY: y,
    };
    figure.window.emit("pointerdown", { ...event, buttons: 1 });
    figure.window.emit("pointerup", { ...event, buttons: 0 });
    figure.stage.emit("click", event);
  }

  tap(80, 100);
  tap(640, 450);
  figure.tick(20);
  assert.equal(figure.shaderValues.get("uHand"), 0);
  tap(640, 229);
  for (let timeMs = 40; timeMs <= 600; timeMs += 20) figure.tick(timeMs);
  assert.equal(figure.shaderValues.get("uHand"), 1);
  assert.ok(figure.shaderValues.get("uSlide")! < 0.5);
  assert.equal(openedCards, 0);
  figure.handle!.destroy();
});

const resolutionCases = [
  { name: "large desktop", options: {}, expected: [1060, 530] },
  { name: "small Retina desktop canvas", options: { stageWidth: 400, stageHeight: 320 }, expected: [500, 400] },
  { name: "standard density desktop canvas", options: { stageWidth: 400, stageHeight: 320, devicePixelRatio: 1 }, expected: [400, 320] },
  { name: "phone", options: { coarse: true, stageWidth: 378, stageHeight: 520 }, expected: [378, 520] },
  { name: "large touch screen", options: { coarse: true }, expected: [632, 316] },
];

for (const { name, options, expected } of resolutionCases) {
  test(`initial canvas resolution on a ${name}`, () => {
    const { handle, canvas, stats } = renderer(options);
    assert.ok(handle);
    assert.deepEqual([canvas.width, canvas.height], expected);
    assert.equal(stats().draws, 0, "do not draw before the intersection observer confirms visibility");
    handle.destroy();
  });
}

for (const refreshHz of [60, 90, 120, 144]) {
  test(`the idle figure sleeps and follows the pointer at 60 fps on a ${refreshHz} Hz display`, () => {
    const figure = renderer();
    figure.visible(true);
    for (let frame = 0; frame < refreshHz; frame++) {
      figure.window.emit("pointermove", { pointerType: "mouse", clientX: 0, clientY: 0 });
      figure.tick(frame * 1000 / refreshHz);
    }
    assert.equal(figure.stats().draws, 1);
    assert.equal(figure.stats().pending, 0);
    for (let frame = refreshHz; frame < 2 * refreshHz; frame++) {
      figure.moveOverFigure();
      figure.tick(frame * 1000 / refreshHz);
    }
    assert.equal(figure.stats().draws, 61);
    figure.handle!.destroy();
  });
}

test("personal cards can reverse mid-entrance, settle in 320ms and reuse the figure behind them", () => {
  const figure = renderer();
  const handle = figure.handle!;
  handle.setCards([{ label: "장르", title: "SF", lines: ["평균 ★ 4.7"] }]);
  const card = figure.cardRow.children[0];
  figure.visible(true);
  figure.tick(0);
  const initialDraws = figure.stats().draws;
  handle.open();
  figure.tick(20);
  figure.tick(100);
  const openingOpacity = Number(card.style.opacity);
  assert.ok(openingOpacity > 0 && openingOpacity < 1);
  handle.close();
  figure.tick(120);
  const closingOpacity = Number(card.style.opacity);
  assert.ok(closingOpacity > 0 && closingOpacity < openingOpacity);
  handle.open();
  for (let time = 140; time <= 440; time += 20) figure.tick(time);
  assert.equal(card.style.opacity, "1.000");
  assert.equal(figure.stats().pending, 0);
  assert.equal(figure.stats().draws, initialDraws);
  figure.stage.clientWidth -= 100;
  figure.window.emit("resize");
  figure.tick(460);
  assert.equal(figure.stats().draws, initialDraws + 1);
  handle.close();
  for (let time = 480; time <= 700; time += 20) figure.tick(time);
  assert.equal(figure.cardRow.hidden, true);
  assert.equal(figure.stats().pending, 0);
  handle.destroy();
});

for (const end of ["pointerup", "missing pointerup", "lostpointercapture", "blur", "hidden", "pointercancel"]) {
  test(`mouse drag stops rotating on ${end} and buttonless movement cannot restart it`, () => {
    const figure = renderer();
    const handle = figure.handle!;
    handle.setCards([{ label: "장르", title: "음악", lines: [] }]);
    figure.visible(true);
    handle.open();
    for (let time = 0; time <= 400; time += 20) figure.tick(time);

    const card = figure.cardRow.children[0];
    const mouse = { target: card, pointerType: "mouse", pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: 300, clientY: 200 };
    const initial = card.style.transform;
    figure.window.emit("pointerdown", mouse);
    figure.tick(420);
    figure.window.emit("pointermove", { ...mouse, clientX: 380 });
    figure.tick(440);
    const dragged = card.style.transform;
    assert.notEqual(dragged, initial);

    if (end === "hidden") {
      figure.document.hidden = true;
      figure.document.emit("visibilitychange");
      figure.document.hidden = false;
      figure.document.emit("visibilitychange");
    } else if (end === "lostpointercapture") {
      figure.stage.emit(end, mouse);
    } else if (end !== "missing pointerup") {
      figure.window.emit(end, { ...mouse, buttons: 0, clientX: 380 });
    }
    figure.window.emit("pointermove", { ...mouse, button: -1, buttons: 0, clientX: 520 });
    for (let time = 460; time <= 900; time += 20) figure.tick(time);
    assert.equal(card.style.transform, dragged);
    assert.equal(figure.stats().pending, 0);
    handle.destroy();
  });
}

test("only the pointer that started a primary-button drag can turn or release the cards", () => {
  const figure = renderer({ reducedMotion: true });
  const handle = figure.handle!;
  handle.setCards([{ label: "장르", title: "음악", lines: [] }]);
  figure.visible(true);
  handle.open();
  figure.tick(0);
  const card = figure.cardRow.children[0];
  const initial = card.style.transform;
  const mouse = { target: card, pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0, buttons: 1, clientX: 300, clientY: 200 };
  figure.window.emit("pointerdown", { ...mouse, button: 2, buttons: 2 });
  figure.window.emit("pointermove", { ...mouse, buttons: 2, clientX: 400 });
  figure.tick(40);
  assert.equal(card.style.transform, initial);

  figure.window.emit("pointerdown", mouse);
  const otherPointer = { ...mouse, pointerId: 2, pointerType: "touch", clientX: 400 };
  figure.window.emit("pointermove", otherPointer);
  figure.window.emit("pointerup", { ...otherPointer, buttons: 0 });
  figure.tick(80);
  assert.equal(card.style.transform, initial);
  figure.window.emit("pointermove", { ...mouse, clientX: 400 });
  figure.tick(120);
  assert.notEqual(card.style.transform, initial);
  handle.destroy();
});

test("reduced motion opens and closes a personal card row in one frame", () => {
  const figure = renderer({ reducedMotion: true });
  const handle = figure.handle!;
  handle.setCards([{ label: "장르", title: "SF", lines: [] }]);
  figure.visible(true);
  figure.tick(0);
  handle.open();
  figure.tick(100);
  assert.equal(figure.cardRow.children[0].style.opacity, "1.000");
  assert.equal(figure.stats().pending, 0);
  handle.close();
  figure.tick(200);
  assert.equal(figure.cardRow.hidden, true);
  handle.destroy();
});

test("reading the preview stops rendering, and closing it allows the next gesture", () => {
  const figure = renderer();
  figure.visible(true);
  figure.tick(0);
  figure.handle!.open();
  figure.tick(100);
  assert.equal(figure.toggles.at(-1), true);
  const drawsAtOpen = figure.stats().draws;
  for (let frame = 1; frame <= 60; frame++) {
    figure.moveOverFigure();
    figure.tick(100 + frame * 1000 / 60);
  }
  assert.equal(figure.stats().draws, drawsAtOpen);
  assert.equal(figure.stats().pending, 0);
  figure.handle!.close();
  figure.tick(1200);
  assert.equal(figure.toggles.at(-1), false);
  figure.handle!.pushGlasses("side");
  figure.tick(1250);
  assert.ok(figure.shaderValues.get("uHand")! > 0);
  figure.handle!.destroy();
});

test("카드가 3D 장면을 가리면 화면 교차 알림 없이도 렌더링을 쉰다", () => {
  const figure = renderer();
  figure.visible(true);
  figure.tick(0);
  figure.handle!.pushGlasses("side");
  figure.tick(40);
  const drawsBeforeCover = figure.stats().draws;
  figure.stage.hidden = true;
  figure.window.emit("resize");
  figure.tick(80);
  assert.equal(figure.stats().draws, drawsBeforeCover);
  assert.equal(figure.stats().pending, 0);

  figure.stage.hidden = false;
  figure.moveOverFigure();
  figure.window.emit("resize");
  figure.tick(120);
  assert.equal(figure.stats().draws, drawsBeforeCover + 1);
  figure.handle!.destroy();
});

test("reduced motion caps pointer tracking at 30 fps and stops when the figure settles", () => {
  const figure = renderer({ reducedMotion: true });
  figure.visible(true);
  for (let frame = 0; frame < 120; frame++) {
    figure.moveOverFigure();
    figure.tick(frame * 1000 / 120);
  }
  assert.equal(figure.stats().draws, 30);
  for (let frame = 120; frame < 245; frame++) figure.tick(frame * 1000 / 120);
  assert.equal(figure.stats().pending, 0);
  figure.handle!.destroy();
});

test("the hand reaches the frame, lifts it and returns, with the extra bounce disabled for reduced motion", () => {
  for (const reducedMotion of [false, true]) {
    const figure = renderer({ reducedMotion });
    figure.visible(true);
    figure.tick(0);
    figure.handle!.pushGlasses("side");
    const poses = [];
    for (let frame = 1; frame <= 39; frame++) {
      const timeMs = frame * 1000 / 30;
      figure.tick(timeMs);
      poses.push({ timeMs, hand: figure.shaderValues.get("uHand"), slide: figure.shaderValues.get("uSlide")! });
    }
    const contact = poses.find(pose => pose.hand === 1);
    assert.ok(contact && contact.timeMs >= 400 && contact.timeMs < 470);
    assert.ok(poses.some(pose => pose.hand === 1 && pose.slide < 0.02), "glasses lift while the hand is touching them");
    assert.equal(poses.some(pose => pose.slide < 0), !reducedMotion);
    const rest = poses.find(pose => pose.timeMs > contact.timeMs && pose.hand === 0);
    assert.ok(rest && rest.timeMs >= 1200 && rest.timeMs <= 1300);
    figure.handle!.destroy();
  }
});

test("resting frames reuse the hand pose and restore it when the gesture finishes", () => {
  const figure = renderer();
  figure.visible(true);
  for (let frame = 0; frame < 60; frame++) figure.tick(frame * 1000 / 60);
  assert.equal(figure.handPoseUploads.length, 1);
  const restingPose = figure.handPoseUploads[0];
  figure.handle!.pushGlasses("side");
  for (let frame = 60; frame < 85; frame++) figure.tick(frame * 1000 / 60);
  assert.notDeepEqual(figure.handPoseUploads.at(-1), restingPose);
  for (let frame = 85; frame < 140; frame++) figure.tick(frame * 1000 / 60);
  assert.deepEqual(figure.handPoseUploads.at(-1), restingPose);
  const uploadsAfterGesture = figure.handPoseUploads.length;
  for (let frame = 140; frame < 180; frame++) figure.tick(frame * 1000 / 60);
  assert.equal(figure.handPoseUploads.length, uploadsAfterGesture);
  figure.handle!.destroy();
});

test("hidden/offscreen figures cancel rendering, resume once, and release GPU resources on unmount", () => {
  const r = renderer();
  r.visible(true); r.tick(0);
  r.document.hidden = true; r.document.emit("visibilitychange");
  assert.equal(r.stats().pending, 0);
  const before = r.stats().draws; r.tick(1000);
  assert.equal(r.stats().draws, before);
  r.document.hidden = false; r.document.emit("visibilitychange");
  r.document.emit("visibilitychange");
  assert.equal(r.stats().pending, 1);
  r.visible(false); assert.equal(r.stats().pending, 0);
  r.visible(true); r.tick(2000);
  r.handle!.destroy();
  assert.deepEqual(r.stats(), { draws: before + 1, pending: 0, released: 1, deletedBuffers: 1, deletedPrograms: 1, deletedShaders: 2 });
  assert.ok(r.observers.every(observer => observer.disconnected));
  assert.ok([...r.window.listeners.values(), ...r.document.listeners.values()].every(handlers => handlers.size === 0));
});

test("a slow device keeps full detail at 30 fps, then retries 60 fps after sustained recovery", () => {
  const figure = renderer();
  figure.visible(true);
  const initialWidth = figure.canvas.width;
  let now = 0;
  function advanceFrames(count: number, refreshHz: number) {
    const drawsBefore = figure.stats().draws;
    for (let frame = 0; frame < count; frame++) {
      figure.moveOverFigure();
      figure.tick(now);
      now += 1000 / refreshHz;
    }
    return figure.stats().draws - drawsBefore;
  }
  advanceFrames(60, 30);
  assert.equal(advanceFrames(120, 120), 30);
  assert.equal(figure.canvas.width, initialWidth);
  advanceFrames(1200, 120);
  assert.equal(advanceFrames(120, 120), 60);
  figure.handle!.destroy();
});

test("if 30 fps also misses its budget, the renderer reduces the actual canvas resolution", () => {
  const figure = renderer();
  figure.visible(true);
  const initialArea = figure.canvas.width * figure.canvas.height;
  for (let frame = 0; frame < 24; frame++) { figure.moveOverFigure(); figure.tick(frame * 100); }
  assert.equal(figure.canvas.width * figure.canvas.height, initialArea);
  for (let frame = 24; frame < 48; frame++) { figure.moveOverFigure(); figure.tick(frame * 100); }
  assert.ok(figure.canvas.width * figure.canvas.height < initialArea * 0.75);
  figure.handle!.destroy();
});

test("failed shaders release the failed context and context loss stops the loop", () => {
  const failed = renderer({ failShader: true });
  assert.equal(failed.handle, null);
  assert.equal(failed.stats().released, 1);
  assert.equal(failed.stats().deletedShaders, 2);
  const r = renderer(); r.visible(true); r.tick(0);
  r.canvas.emit("webglcontextlost");
  assert.equal(r.stats().pending, 0);
  r.document.emit("visibilitychange");
  assert.equal(r.stats().pending, 0);
  r.handle!.destroy();
});

test("크기와 픽셀 비율이 그대로면 창 크기 알림이나 터치 스크롤로 다시 그리지 않는다", () => {
  const figure = renderer({ stageWidth: 400, stageHeight: 320, devicePixelRatio: 1 });
  figure.visible(true);
  figure.tick(0);
  assert.equal(figure.stats().draws, 1);
  figure.window.emit("resize");
  figure.window.emit("pointerdown", {
    target: figure.canvas, isPrimary: true, pointerId: 1, pointerType: "touch",
    button: 0, clientX: 200, clientY: 180,
  });
  figure.tick(20);
  figure.window.emit("pointercancel", { pointerId: 1 });
  figure.tick(40);
  assert.equal(figure.stats().draws, 1);
  assert.equal(figure.stats().pending, 0);

  figure.window.devicePixelRatio = 2;
  figure.window.emit("resize");
  figure.tick(60);
  assert.equal(figure.stats().draws, 2);
  assert.equal(figure.canvas.width, 500);
  figure.handle!.destroy();
});

for (const interaction of ["마우스 이동", "안경 탭", "배경 탭"]) {
  test(`포스터를 보는 동안 GPU 작업을 쉬고 첫 ${interaction}으로 한 번만 시작한다`, () => {
    const figure = renderer({ renderInWorker: true, withPoster: true });
    const worker = figure.workers[0];
    figure.visible(true);
    figure.poster.emit("pointermove", { pointerType: "touch", clientX: 640, clientY: 229 });
    figure.window.emit("resize");
    figure.visible(false);
    figure.visible(true);
    figure.tick(30_000);
    assert.equal(worker.sent.length, 0);
    assert.equal(figure.initialization().canvasTransfers, 0);
    assert.equal(figure.initialization().timers, 0);
    assert.equal(figure.stats().pending, 0);

    if (interaction === "마우스 이동") {
      for (const clientX of [680, 720, 760]) {
        figure.poster.emit("pointermove", { pointerType: "mouse", clientX, clientY: 229 });
      }
    } else if (interaction === "안경 탭") {
      figure.handle!.tapGlasses(30_000);
    } else {
      figure.handle!.tapBackground(1040, 350);
    }
    assert.deepEqual(worker.sent.map(message => message.type), ["init"]);
    assert.equal(figure.initialization().canvasTransfers, 1);
    worker.receive({ type: "ready" });
    figure.tick(30_050);
    const firstFrame = figure.workerDraws()[0].frame!;
    if (interaction === "안경 탭") {
      assert.ok(firstFrame.hand > 0);
    } else {
      assert.ok(firstFrame.yaw > 0);
      assert.equal(firstFrame.hand, 0);
    }
    assert.equal(figure.initialization().firstDraws, 0);
    worker.receive({ type: "drawn", durationMs: 16 });
    assert.equal(figure.initialization().firstDraws, 1);
    figure.handle!.destroy();
    assert.equal(figure.poster.listeners.get("pointermove")?.size, 0);
  });
}

test("Worker가 준비되고 첫 프레임을 완료할 때만 실시간 장면을 표시한다", () => {
  const figure = renderer({ renderInWorker: true });
  const worker = figure.workers[0];
  assert.ok(figure.handle);
  assert.ok(worker);
  assert.deepEqual(worker.sent.map(message => message.type), ["init"]);
  assert.match(String(worker.url), /glass-figure-worker\.js$/);
  assert.equal(worker.transferred[0]?.length, 1);
  assert.equal(figure.initialization().canvasTransfers, 1);
  assert.equal(figure.initialization().contextRequests, 0);
  assert.equal(figure.initialization().firstDraws, 0);

  figure.visible(true);
  figure.tick(0);
  assert.equal(figure.workerDraws().length, 0);
  worker.receive({ type: "ready" });
  figure.tick(20);
  assert.equal(figure.workerDraws().length, 1);
  assert.equal(figure.initialization().firstDraws, 0);

  // GPU의 이전 프레임이 아직 끝나지 않았다면 마우스 움직임을 추가로 보내지 않습니다.
  for (let time = 40; time <= 100; time += 20) {
    figure.moveOverFigure();
    figure.tick(time);
  }
  assert.equal(figure.workerDraws().length, 1);
  worker.receive({ type: "drawn", durationMs: 20 });
  assert.equal(figure.initialization().firstDraws, 1);
  figure.moveOverFigure();
  figure.tick(150);
  assert.equal(figure.workerDraws().length, 2);
  worker.receive({ type: "drawn", durationMs: 20 });
  assert.equal(figure.initialization().firstDraws, 1);
  assert.equal(figure.stats().draws, 0);
  figure.handle.destroy();
  assert.ok(worker.terminated);
  assert.equal(figure.initialization().timers, 0);
  worker.receive({ type: "drawn", durationMs: 20 });
  worker.receive({ type: "error" });
  assert.equal(figure.initialization().contextLosses, 0);
  assert.equal(figure.stats().pending, 0);
});

test("Worker가 프레임을 그리는 중에 카드를 열어도 다시 화면이 보일 때까지 그리지 않는다", () => {
  const figure = renderer({ renderInWorker: true });
  const worker = figure.workers[0];
  figure.visible(true);
  worker.receive({ type: "ready" });
  figure.tick(0);
  assert.equal(figure.workerDraws().length, 1);

  figure.stage.hidden = true;
  figure.document.emit("visibilitychange");
  worker.receive({ type: "drawn", durationMs: 20 });
  figure.tick(100);
  assert.equal(figure.initialization().firstDraws, 0);
  assert.equal(figure.workerDraws().length, 1);
  assert.equal(figure.stats().pending, 0);

  figure.stage.hidden = false;
  figure.moveOverFigure();
  figure.window.emit("resize");
  figure.tick(200);
  assert.equal(figure.workerDraws().length, 2);
  worker.receive({ type: "drawn", durationMs: 20 });
  assert.equal(figure.initialization().firstDraws, 1);
  figure.handle!.destroy();
});

test("Worker GPU 처리 시간을 기준으로 품질을 조절하고 프레임을 한 개씩 전송한다", () => {
  const figure = renderer({ renderInWorker: true });
  const worker = figure.workers[0];
  figure.visible(true);
  worker.receive({ type: "ready" });
  let now = 0;
  function advanceFrames(frameCount: number, completionDurationMs: number) {
    const areas: number[] = [];
    for (let frame = 0; frame < frameCount; frame++) {
      const priorDrawCount = figure.workerDraws().length;
      // Display frames and GPU acknowledgements are independent. Advance the display
      // while the last GPU completion is pending, rather than making it synchronous.
      for (let tick = 0; tick < 100 && figure.workerDraws().length === priorDrawCount; tick++) {
        now += 1000 / 60;
        figure.moveOverFigure();
        figure.tick(now);
      }
      const submitted = figure.workerDraws();
      assert.equal(submitted.length, priorDrawCount + 1);
      const frameSize = submitted.at(-1)!.frame!;
      areas.push(frameSize.width * frameSize.height);
      const completeAt = now + completionDurationMs;
      while (now + 1000 / 60 < completeAt) {
        now += 1000 / 60;
        figure.moveOverFigure();
        figure.tick(now);
      }
      now = completeAt;
      figure.tick(now);
      assert.equal(figure.workerDraws().length, submitted.length);
      worker.receive({ type: "drawn", durationMs: completionDurationMs });
    }
    return areas;
  }
  const fastAreas = advanceFrames(90, 5);
  assert.ok(fastAreas[0] < 200_000, "start with a conservative pixel budget");
  assert.ok(Math.max(...fastAreas) > fastAreas[0], "increase detail after confirming fast rendering");
  assert.ok(Math.max(...fastAreas) <= 562_500, "respect the original desktop resolution budget");
  const slowAreas = advanceFrames(90, 160);
  assert.ok(slowAreas.at(-1)! < Math.max(...fastAreas), "reduce detail when drawing persistently misses its target");
  assert.equal(figure.initialization().contextRequests, 0);
  figure.handle!.destroy();
});

test("Worker 응답이 빨라도 다음 화면 갱신이 밀리면 해상도를 높이지 않는다", () => {
  const figure = renderer({ renderInWorker: true });
  const worker = figure.workers[0];
  figure.visible(true);
  worker.receive({ type: "ready" });
  figure.tick(0);
  const initialFrame = figure.workerDraws()[0].frame!;
  figure.tick(5);
  worker.receive({ type: "drawn", durationMs: 1 });
  figure.tick(205);
  const nextFrame = figure.workerDraws().at(-1)!.frame!;
  assert.ok(nextFrame.width * nextFrame.height < initialFrame.width * initialFrame.height);
  figure.handle!.destroy();
});

test("Worker 실패나 응답 지연은 Worker를 종료시키고 3D 대체 화면으로 넘어간다", () => {
  for (const failure of ["error", "init timeout", "draw timeout"]) {
    const figure = renderer({ renderInWorker: true });
    const worker = figure.workers[0];
    figure.visible(true);
    const expectedDraws = failure === "draw timeout" ? 1 : 0;
    if (failure === "draw timeout") {
      worker.receive({ type: "ready" });
      figure.tick(0);
      assert.equal(figure.workerDraws().length, expectedDraws);
    }
    if (failure === "error") worker.receive({ type: "error" });
    else figure.tick(30_000);
    assert.equal(figure.initialization().contextLosses, 1);
    assert.equal(figure.initialization().contextRequests, 0);
    assert.equal(figure.initialization().firstDraws, 0);
    assert.equal(figure.initialization().timers, 0);
    assert.ok(worker.terminated);
    worker.receive({ type: "ready" });
    worker.receive({ type: "drawn", durationMs: 20 });
    worker.receive({ type: "error" });
    figure.tick(30_100);
    assert.equal(figure.initialization().firstDraws, 0);
    assert.equal(figure.initialization().contextLosses, 1);
    assert.equal(figure.workerDraws().length, expectedDraws);
    assert.equal(figure.stats().pending, 0);
  }
  const unavailable = renderer({ renderInWorker: true, workerAvailable: false });
  assert.equal(unavailable.handle, null);
  assert.equal(unavailable.initialization().contextRequests, 0);
  assert.equal(unavailable.workers.length, 0);
});

test("Worker는 실제 GPU 작업이 끝난 뒤 완료를 보내고 종료된 렌더러를 다시 사용하지 않는다", () => {
  const calls: string[] = [];
  const acknowledgements: RenderMessage[] = [];
  let now = 0;
  const canvas = new EventTargetStub();
  const self = Object.assign(new EventTargetStub(), {
    importScripts(path: string) { assert.equal(path, "./glass-figure-renderer.js"); },
    createGlassFigureRenderer(receivedCanvas: EventTargetStub, accent: number[], refuseSlowContext: boolean) {
      assert.equal(receivedCanvas, canvas);
      assert.deepEqual(accent, [1, 0.5, 0]);
      assert.equal(refuseSlowContext, true);
      return {
        draw() { calls.push("draw"); now += 3; },
        finish() { calls.push("finish"); now += 7; },
        destroy() { calls.push("destroy"); },
      };
    },
    postMessage(message: RenderMessage) {
      calls.push(message.type);
      acknowledgements.push(structuredClone(message));
    },
  });
  const context = createContext({ self, performance: { now: () => now } });
  runInContext(workerSource, context);
  self.emit("message", { data: { type: "init", canvas, accent: [1, 0.5, 0] } });
  self.emit("message", { data: { type: "draw", frame: {} } });
  assert.deepEqual(calls, ["ready", "draw", "finish", "drawn"]);
  assert.deepEqual(acknowledgements[1], { type: "drawn", durationMs: 10 });

  canvas.emit("webglcontextlost");
  self.emit("message", { data: { type: "draw", frame: {} } });
  self.emit("message", { data: { type: "destroy" } });
  assert.deepEqual(calls, ["ready", "draw", "finish", "drawn", "destroy", "error"]);
  assert.equal(canvas.listeners.get("webglcontextlost")?.size, 0);
});
