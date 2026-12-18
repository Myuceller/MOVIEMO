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
    ReactNativeWebView: {
      postMessage(payload: string) {
        messages.push(JSON.parse(payload));
      },
    },
  });
  const body = { style: { backgroundColor: "#fafafa" } };
  const document = Object.assign(new EventTarget(), { body, hidden: false, querySelector: () => null });
  const bounds = { left: 20, top: 100, width: 350, height: 500, bottom: 600 };
  const stage = Object.assign(new EventTarget(), {
    style: { background: "" },
    getBoundingClientRect: () => bounds,
  });
  const poster = { style: { opacity: "", touchAction: "", transition: "" } };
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
    id, messages, window, stage, body, poster, scene, options, handle, observers, frames, timers,
    frame: () => window.dispatchEvent(new CustomEvent("scenelog-frame", { detail: id })),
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
  const { id, messages, window, stage, body, poster, scene, frame, options } = mountStage();
  assert.deepEqual(messages[0], {
    type: "stage", id, left: 20, top: 100, width: 350, height: 500, viewport: 390,
  });
  window.dispatchEvent(new CustomEvent("scenelog-frame", { detail: "previous" }));
  assert.equal(poster.style.opacity, "");
  assert.equal(body.style.backgroundColor, "#fafafa");
  frame();
  frame();
  assert.equal(options.onFirstDraw.mock.callCount(), 1);
  assert.equal(body.style.backgroundColor, "transparent");
  assert.equal(stage.style.background, "transparent");
  assert.equal(poster.style.opacity, "0");
  assert.equal(poster.style.touchAction, "pan-y");
  assert.equal(scene.style.pointerEvents, "none");
});

test("스크롤과 카드 열기 중에는 늦게 온 프레임을 무시하고 재개 후 새 프레임을 기다린다", () => {
  const bridge = mountStage();
  bridge.frame();
  bridge.window.dispatchEvent(new Event("scroll"));
  bridge.window.dispatchEvent(new Event("scroll"));
  bridge.frame();
  assert.equal(bridge.poster.style.opacity, "");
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

test("주 터치의 위치를 무대 좌표로 바꾸고 터치 해제와 안경 탭을 같은 무대로 보낸다", () => {
  const { stage, handle, messages, id } = mountStage();
  function touch(type: string, clientX: number, isPrimary: boolean) {
    stage.dispatchEvent(Object.assign(new Event(type), { isPrimary, clientX, clientY: 350 }));
  }
  touch("pointerdown", 195, true);
  touch("pointermove", 20, false);
  touch("pointermove", 370, true);
  stage.dispatchEvent(new Event("pointerup"));
  handle.tapGlasses();
  assert.deepEqual(messages.slice(1), [
    { type: "look", id, x: 0, y: 0.37 },
    { type: "look", id, x: 1, y: 0.37 },
    { type: "release", id },
    { type: "glasses", id },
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
  bridge.stage.dispatchEvent(new Event("pointerup"));
  bridge.window.dispatchEvent(new Event("resize"));
  bridge.frame();
  assert.equal(bridge.messages.at(-1)?.type, "dispose");
  assert.equal(bridge.observers.size, 0);
  assert.equal(bridge.timers.size, 0);
  assert.equal(bridge.frames.size, 0);
  assert.equal(bridge.scene.style.pointerEvents, "");
  assert.equal(bridge.poster.style.touchAction, "");
  assert.equal(bridge.poster.style.transition, "");
  assert.equal(bridge.poster.style.opacity, "");
});
