import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { startVisibleFigureTimer } from "../src/lib/figure-bubble-visibility";

const DELAY_MS = 1000;
const MINIMUM_VISIBLE_RATIO = 0.5;

function mockBrowserGlobal(context: TestContext, name: string, value: unknown) {
  const previousDescriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  context.after(() => {
    if (previousDescriptor) Object.defineProperty(globalThis, name, previousDescriptor);
    else Reflect.deleteProperty(globalThis, name);
  });
}

function mockFigureBrowser(context: TestContext, options: { hidden?: boolean; hasIntersectionObserver?: boolean } = {}) {
  const { hidden = false, hasIntersectionObserver = true } = options;
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const browserWindow = Object.assign(new EventTarget(), {
    innerWidth: 100,
    innerHeight: 100,
    setTimeout,
    clearTimeout,
  });
  const browserDocument = Object.assign(new EventTarget(), { hidden });
  let viewportRatio = 1;
  const figure = {
    isConnected: true,
    getBoundingClientRect() {
      const top = 100 * (1 - viewportRatio);
      return { top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100 };
    },
  } as HTMLElement;

  type IntersectionEntry = Pick<IntersectionObserverEntry, "isIntersecting" | "intersectionRatio">;
  const observers: IntersectionObserverStub[] = [];
  class IntersectionObserverStub {
    observedElement: HTMLElement | undefined;
    isDisconnected = false;

    constructor(public callback: (entries: IntersectionEntry[]) => void, public options: IntersectionObserverInit) {
      observers.push(this);
    }

    observe(element: HTMLElement) { this.observedElement = element; }
    disconnect() { this.isDisconnected = true; }
  }

  mockBrowserGlobal(context, "window", browserWindow);
  mockBrowserGlobal(context, "document", browserDocument);
  mockBrowserGlobal(context, "IntersectionObserver", hasIntersectionObserver ? IntersectionObserverStub : undefined);

  return {
    figure,
    getObserver() { return observers[0]; },
    setHidden(isHidden: boolean) {
      browserDocument.hidden = isHidden;
      browserDocument.dispatchEvent(new Event("visibilitychange"));
    },
    setViewportRatio(ratio: number) { viewportRatio = ratio; },
    reportIntersection(ratio: number) {
      const observer = observers[0];
      assert.ok(observer);
      observer.callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]);
    },
    scroll() { browserWindow.dispatchEvent(new Event("scroll")); },
    resize() { browserWindow.dispatchEvent(new Event("resize")); },
    advanceTime(milliseconds: number) { context.mock.timers.tick(milliseconds); },
  };
}

test("숨겨진 탭과 충분히 교차하지 않은 말풍선은 시간이나 열람 기회를 소비하지 않는다", context => {
  const browser = mockFigureBrowser(context, { hidden: true });
  const onVisible = context.mock.fn();
  const onElapsed = context.mock.fn();
  const stopTimer = startVisibleFigureTimer(browser.figure, {
    delayMs: DELAY_MS, minimumVisibleRatio: MINIMUM_VISIBLE_RATIO, isPaused: false, onVisible, onElapsed,
  });
  assert.equal(browser.getObserver()?.observedElement, browser.figure);
  assert.equal(browser.getObserver()?.options.threshold, MINIMUM_VISIBLE_RATIO);

  browser.advanceTime(DELAY_MS);
  browser.reportIntersection(1);
  browser.advanceTime(DELAY_MS);
  browser.reportIntersection(0.49);
  browser.setHidden(false);
  browser.advanceTime(DELAY_MS);
  assert.equal(onVisible.mock.callCount(), 0);
  assert.equal(onElapsed.mock.callCount(), 0);

  // 교차 알림이 먼저 도착했더라도 현재 화면 위치가 기준 미만이면 기다린다.
  browser.setViewportRatio(0);
  browser.reportIntersection(1);
  browser.advanceTime(DELAY_MS);
  assert.equal(onVisible.mock.callCount(), 0);
  assert.equal(onElapsed.mock.callCount(), 0);

  browser.setViewportRatio(0.5);
  browser.reportIntersection(0.5);
  assert.equal(onVisible.mock.callCount(), 1);
  browser.advanceTime(DELAY_MS - 1);
  assert.equal(onElapsed.mock.callCount(), 0);
  browser.advanceTime(1);
  assert.equal(onElapsed.mock.callCount(), 1);
  stopTimer();
});

test("대기 중 탭을 숨기거나 화면 밖으로 스크롤하면 복귀할 때 대기 시간이 처음부터 시작된다", context => {
  const browser = mockFigureBrowser(context);
  const onElapsed = context.mock.fn();
  const stopTimer = startVisibleFigureTimer(browser.figure, {
    delayMs: DELAY_MS, minimumVisibleRatio: MINIMUM_VISIBLE_RATIO, isPaused: false, onElapsed,
  });

  browser.reportIntersection(1);
  browser.advanceTime(600);
  browser.setHidden(true);
  browser.advanceTime(DELAY_MS);
  assert.equal(onElapsed.mock.callCount(), 0);

  browser.setHidden(false);
  browser.advanceTime(600);
  browser.setViewportRatio(0);
  browser.reportIntersection(0);
  browser.advanceTime(DELAY_MS);
  assert.equal(onElapsed.mock.callCount(), 0);

  browser.setViewportRatio(1);
  browser.reportIntersection(1);
  browser.advanceTime(DELAY_MS - 1);
  assert.equal(onElapsed.mock.callCount(), 0);
  browser.advanceTime(1);
  assert.equal(onElapsed.mock.callCount(), 1);
  browser.setHidden(true);
  browser.setHidden(false);
  browser.advanceTime(DELAY_MS);
  assert.equal(onElapsed.mock.callCount(), 1);
  stopTimer();
});

test("실제로 보이는 동안 일시 정지하면 열람 처리는 가능하지만 자동 종료하지 않는다", context => {
  const browser = mockFigureBrowser(context);
  const onVisible = context.mock.fn();
  const onElapsed = context.mock.fn();
  const stopTimer = startVisibleFigureTimer(browser.figure, {
    delayMs: DELAY_MS, minimumVisibleRatio: MINIMUM_VISIBLE_RATIO, isPaused: true, onVisible, onElapsed,
  });

  browser.reportIntersection(1);
  assert.equal(onVisible.mock.callCount(), 1);
  browser.advanceTime(DELAY_MS * 2);
  assert.equal(onElapsed.mock.callCount(), 0);
  stopTimer();
});

test("교차 감시를 지원하지 않는 브라우저도 스크롤과 화면 크기 변경으로 가시성을 확인한다", context => {
  const browser = mockFigureBrowser(context, { hasIntersectionObserver: false });
  browser.setViewportRatio(0);
  const onVisible = context.mock.fn();
  const onElapsed = context.mock.fn();
  const stopTimer = startVisibleFigureTimer(browser.figure, {
    delayMs: DELAY_MS, minimumVisibleRatio: MINIMUM_VISIBLE_RATIO, isPaused: false, onVisible, onElapsed,
  });
  browser.advanceTime(DELAY_MS);
  assert.equal(onVisible.mock.callCount(), 0);
  assert.equal(onElapsed.mock.callCount(), 0);

  browser.setViewportRatio(1);
  browser.scroll();
  assert.equal(onVisible.mock.callCount(), 1);
  browser.advanceTime(500);
  browser.setViewportRatio(0);
  browser.scroll();
  browser.advanceTime(DELAY_MS);
  assert.equal(onElapsed.mock.callCount(), 0);

  browser.setViewportRatio(1);
  browser.resize();
  browser.advanceTime(DELAY_MS - 1);
  assert.equal(onElapsed.mock.callCount(), 0);
  stopTimer();
  browser.scroll();
  browser.resize();
  browser.advanceTime(DELAY_MS);
  assert.equal(onElapsed.mock.callCount(), 0);
  assert.equal(onVisible.mock.callCount(), 2);
});

test("타이머 정리 후에는 예정된 시간이나 뒤늦은 교차 알림이 열람을 처리하지 않는다", context => {
  const browser = mockFigureBrowser(context);
  const onVisible = context.mock.fn();
  const onElapsed = context.mock.fn();
  const stopTimer = startVisibleFigureTimer(browser.figure, {
    delayMs: DELAY_MS, minimumVisibleRatio: MINIMUM_VISIBLE_RATIO, isPaused: false, onVisible, onElapsed,
  });
  browser.reportIntersection(1);
  stopTimer();

  assert.equal(browser.getObserver()?.isDisconnected, true);
  browser.reportIntersection(1);
  browser.setHidden(true);
  browser.setHidden(false);
  browser.advanceTime(DELAY_MS);
  assert.equal(onVisible.mock.callCount(), 1);
  assert.equal(onElapsed.mock.callCount(), 0);
});
