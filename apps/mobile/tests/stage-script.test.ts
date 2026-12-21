import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { runInNewContext } from "node:vm";
import { stageScript } from "../src/figure/stage-script";

type FigureHandle = { tapGlasses: () => void; destroy: () => void };
type NativeMessage = { type: string; id: string };

// WebView에 주입하는 스크립트를 그대로 실행하고 화면 갱신과 스크롤 종료만 직접 진행합니다.
function mountStage() {
  const messages: NativeMessage[] = [];
  const window = Object.assign(new EventTarget(), {
    innerWidth: 390,
    innerHeight: 840,
    TouchEvent: Event,
    ReactNativeWebView: {
      postMessage(payload: string) {
        messages.push(JSON.parse(payload));
      },
    },
  });
  const body = { style: { backgroundColor: "#fafafa" } };
  const headZone = {
    style: { pointerEvents: "", touchAction: "" },
    remove: mock.fn(),
  };
  const document = Object.assign(new EventTarget(), {
    body, hidden: false, querySelector: () => null, createElement: () => headZone,
  });
  const bounds = { left: 20, top: 100, width: 350, height: 500, bottom: 600 };
  const stage = Object.assign(new EventTarget(), {
    style: { background: "" },
    getBoundingClientRect: () => bounds,
  });
  const poster = Object.assign(new EventTarget(), {
    appendChild: mock.fn(),
    style: { opacity: "", touchAction: "", transition: "", userSelect: "", webkitUserSelect: "", webkitTouchCallout: "" },
  });
  const scene = {
    parentElement: stage,
    previousElementSibling: poster,
    hidden: false,
    style: { pointerEvents: "" },
  };

  const observers = new Set<Observer>();
  class Observer {
    targets = new Set<object>();
    constructor(readonly notify: () => void) {}
    observe(target: object) {
      this.targets.add(target);
      observers.add(this);
    }
    disconnect() {
      observers.delete(this);
    }
  }

  const frames = new Map<number, () => void>();
  const timers = new Map<number, () => void>();
  let nextId = 0;
  function runPending(queue: Map<number, () => void>) {
    const callbacks = [...queue.values()];
    queue.clear();
    callbacks.forEach((callback) => callback());
  }

  const options = { onFirstDraw: mock.fn(), onContextLost: mock.fn() };
  const handle: FigureHandle = runInNewContext(stageScript + "\nwindow.mountGlassFigure(scene, options);", {
    window, document, scene, options, Event,
    ResizeObserver: Observer,
    MutationObserver: Observer,
    requestAnimationFrame(callback: () => void) {
      frames.set(++nextId, callback);
      return nextId;
    },
    cancelAnimationFrame: (id: number) => frames.delete(id),
    setTimeout(callback: () => void) {
      timers.set(++nextId, callback);
      return nextId;
    },
    clearTimeout: (id: number) => timers.delete(id),
  });
  runPending(frames);
  assert.equal(messages[0].type, "stage");
  const { id } = messages[0];

  return {
    id, messages, window, stage, body, poster, headZone, scene, options, handle, observers, frames, timers,
    frame: () => window.dispatchEvent(new CustomEvent("scenelog-frame", { detail: id })),
    draw: () => runPending(frames),
    touch(type: string, clientX: number, clientY: number, identifier = 1, target: object = headZone) {
      const point = { clientX, clientY, identifier, target };
      const event = Object.assign(new Event(type, { cancelable: true }), {
        touches: type === "touchstart" || type === "touchmove" ? [point] : [],
        changedTouches: [point],
      });
      poster.dispatchEvent(event);
      return event;
    },
    finishScroll() {
      runPending(timers);
      runPending(frames);
    },
    setCardsOpen(open: boolean) {
      scene.hidden = open;
      for (const observer of observers) {
        if (observer.targets.has(scene)) observer.notify();
      }
      runPending(frames);
    },
  };
}

test("자기 무대의 첫 프레임이 그려질 때만 포스터를 숨기고 웹 터치 영역을 유지한다", () => {
  const { id, messages, window, stage, body, poster, headZone, scene, frame, options } = mountStage();
  assert.deepEqual(messages[0], {
    type: "stage", id, left: 20, top: 100, width: 350, height: 500, viewport: 390,
  });
  window.dispatchEvent(new CustomEvent("scenelog-frame", { detail: "previous" }));
  assert.equal(poster.style.opacity, "");
  assert.equal(headZone.style.pointerEvents, "none");
  assert.equal(body.style.backgroundColor, "#fafafa");
  frame();
  frame();
  assert.equal(options.onFirstDraw.mock.callCount(), 1);
  assert.equal(body.style.backgroundColor, "transparent");
  assert.equal(stage.style.background, "transparent");
  assert.equal(poster.style.opacity, "0");
  assert.equal(poster.style.touchAction, "pan-y");
  assert.equal(poster.style.webkitTouchCallout, "none");
  assert.equal(poster.style.userSelect, "none");
  assert.equal(poster.appendChild.mock.calls[0].arguments[0], headZone);
  assert.equal(headZone.style.touchAction, "none");
  assert.equal(headZone.style.pointerEvents, "auto");
  assert.equal(scene.style.pointerEvents, "none");
});

test("스크롤과 카드 열기 중에는 늦게 온 프레임을 무시하고 재개 후 새 프레임을 기다린다", () => {
  const bridge = mountStage();
  bridge.frame();
  bridge.window.dispatchEvent(new Event("scroll"));
  bridge.window.dispatchEvent(new Event("scroll"));
  bridge.frame();
  assert.equal(bridge.poster.style.opacity, "");
  assert.equal(bridge.headZone.style.pointerEvents, "none");
  assert.equal(bridge.timers.size, 1);
  bridge.finishScroll();
  assert.equal(bridge.poster.style.opacity, "");
  bridge.frame();
  assert.equal(bridge.poster.style.opacity, "0");
  bridge.setCardsOpen(true);
  bridge.frame();
  assert.equal(bridge.poster.style.opacity, "");
  bridge.setCardsOpen(false);
  bridge.frame();
  assert.equal(bridge.poster.style.opacity, "0");
  assert.equal(bridge.options.onFirstDraw.mock.callCount(), 1);
  assert.deepEqual(bridge.messages.map(({ type }) => type), ["stage", "pause", "stage", "pause", "stage"]);
});

test("주 포인터의 무대 좌표와 해제, 안경 탭을 같은 무대로 보낸다", () => {
  const { poster, handle, messages, id, draw } = mountStage();
  function pointer(type: string, clientX: number, pointerId = 1) {
    poster.dispatchEvent(Object.assign(new Event(type), {
      pointerId, isPrimary: pointerId === 1, button: 0, clientX, clientY: 350,
    }));
  }
  pointer("pointerdown", 195);
  pointer("pointermove", 20, 2);
  pointer("pointerup", 20, 2);
  pointer("pointermove", 370);
  draw();
  pointer("pointerup", 370);
  handle.tapGlasses();
  assert.deepEqual(messages.slice(1), [
    { type: "look", id, x: 0, y: 0.37 },
    { type: "look", id, x: 1, y: 0.37 },
    { type: "release", id },
    { type: "glasses", id },
  ]);
});

test("머리에서 시작한 세로 드래그는 스크롤 없이 프레임별 마지막 좌표를 따라간다", () => {
  const { touch, poster, messages, frames, id, draw } = mountStage();
  poster.dispatchEvent(Object.assign(new Event("pointerdown"), {
    pointerType: "touch", pointerId: 12, isPrimary: true, button: 0, clientX: 195, clientY: 257.5,
  }));
  touch("touchstart", 195, 257.5);
  assert.equal(touch("touchmove", 195, 325).defaultPrevented, true);
  touch("touchmove", 370, 350);
  touch("touchmove", 20, 100, 2);
  touch("touchend", 20, 100, 2);
  assert.equal(frames.size, 1);
  draw();
  touch("touchmove", 20, 100);
  draw();
  touch("touchmove", 195, 257.5);
  assert.equal(touch("touchend", 195, 257.5).defaultPrevented, true);
  draw();
  assert.deepEqual(messages.slice(1), [
    { type: "look", id, x: 0, y: 0 },
    { type: "look", id, x: 1, y: 0.37 },
    { type: "look", id, x: -1, y: -0.63 },
    { type: "release", id },
  ]);
});

test("여백에서 위아래로 밀면 페이지를 스크롤하고 가로로 시작하면 고개를 돌린다", () => {
  const { touch, draw, messages, poster } = mountStage();
  touch("touchstart", 30, 250, 1, poster);
  assert.equal(touch("touchmove", 30, 310).defaultPrevented, false);
  touch("touchend", 30, 310);
  assert.deepEqual(messages.map(({ type }) => type), ["stage", "look", "release"]);
  touch("touchstart", 30, 250, 1, poster);
  assert.equal(touch("touchmove", 120, 250).defaultPrevented, true);
  assert.equal(touch("touchmove", 120, 420).defaultPrevented, true);
  draw();
  touch("touchcancel", 120, 420);
  assert.deepEqual(messages.slice(3).map(({ type }) => type), ["look", "look", "release"]);
});

test("가벼운 탭은 클릭을 허용하고 드래그 취소·화면 전환 후에는 이전 좌표를 보내지 않는다", () => {
  const { touch, draw, messages, setCardsOpen, handle } = mountStage();
  touch("touchstart", 195, 250);
  assert.equal(touch("touchmove", 197, 253).defaultPrevented, false);
  assert.equal(touch("touchend", 197, 253).defaultPrevented, false);
  for (const interrupt of ["touchcancel", "cards", "destroy"]) {
    touch("touchstart", 195, 250);
    touch("touchmove", 370, 350);
    if (interrupt === "touchcancel") touch("touchcancel", 370, 350);
    if (interrupt === "cards") setCardsOpen(true);
    if (interrupt === "destroy") handle.destroy();
    touch("touchend", 370, 350);
    draw();
    if (interrupt === "cards") setCardsOpen(false);
  }
  assert.deepEqual(messages.map(({ type }) => type), [
    "stage", "look", "release", "look", "release",
    "look", "release", "pause", "stage", "look", "release", "dispose",
  ]);
});

test("렌더링 실패 시 포스터를 복원하고 해제 시 예약된 동작과 관찰을 모두 정리한다", () => {
  const bridge = mountStage();
  bridge.frame();
  bridge.window.dispatchEvent(new CustomEvent("scenelog-failure", { detail: bridge.id }));
  assert.equal(bridge.options.onContextLost.mock.callCount(), 1);
  assert.equal(bridge.poster.style.opacity, "");
  assert.equal(bridge.body.style.backgroundColor, "#fafafa");
  assert.equal(bridge.stage.style.background, "");
  bridge.window.dispatchEvent(new Event("scroll"));
  bridge.window.dispatchEvent(new Event("resize"));
  bridge.handle.destroy();
  bridge.touch("touchstart", 195, 250);
  bridge.window.dispatchEvent(new Event("resize"));
  bridge.frame();
  assert.equal(bridge.messages.at(-1)?.type, "dispose");
  assert.equal(bridge.observers.size, 0);
  assert.equal(bridge.timers.size, 0);
  assert.equal(bridge.frames.size, 0);
  assert.equal(bridge.scene.style.pointerEvents, "");
  assert.equal(bridge.poster.style.touchAction, "");
  assert.equal(bridge.poster.style.userSelect, "");
  assert.equal(bridge.poster.style.webkitUserSelect, "");
  assert.equal(bridge.poster.style.webkitTouchCallout, "");
  assert.equal(bridge.headZone.remove.mock.callCount(), 1);
  assert.equal(bridge.poster.style.transition, "");
  assert.equal(bridge.poster.style.opacity, "");
});
