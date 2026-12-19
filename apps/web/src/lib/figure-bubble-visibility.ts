function getViewportVisibleRatio(element: HTMLElement): number {
  const bounds = element.getBoundingClientRect();
  const area = bounds.width * bounds.height;
  if (area <= 0) return 0;

  const visibleWidth = Math.max(0, Math.min(bounds.right, window.innerWidth) - Math.max(bounds.left, 0));
  const visibleHeight = Math.max(0, Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0));
  return (visibleWidth * visibleHeight) / area;
}

/** 화면을 벗어나거나 탭이 숨겨지면 대기 시간을 새로 시작한다. */
export function startVisibleFigureTimer(element: HTMLElement, {
  delayMs, minimumVisibleRatio, isPaused, onVisible, onElapsed,
}: {
  delayMs: number;
  minimumVisibleRatio: number;
  isPaused: boolean;
  onVisible?: () => void;
  onElapsed: () => void;
}): () => void {
  let timer: number | undefined;
  let hasElapsed = false;
  let isDisposed = false;
  let isIntersecting = typeof IntersectionObserver === "undefined";

  function clearTimer() {
    if (timer === undefined) return;
    window.clearTimeout(timer);
    timer = undefined;
  }

  function isVisible() {
    return element.isConnected && !document.hidden && isIntersecting
      && getViewportVisibleRatio(element) >= minimumVisibleRatio;
  }

  function updateTimer() {
    if (isDisposed || !isVisible()) {
      clearTimer();
      return;
    }

    onVisible?.();
    if (isPaused || hasElapsed || timer !== undefined) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      if (isDisposed || !isVisible()) return;
      hasElapsed = true;
      onElapsed();
    }, delayMs);
  }

  let observer: IntersectionObserver | undefined;
  if (typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver(([entry]) => {
      isIntersecting = entry.isIntersecting && entry.intersectionRatio >= minimumVisibleRatio;
      updateTimer();
    }, { threshold: minimumVisibleRatio });
    observer.observe(element);
  } else {
    window.addEventListener("scroll", updateTimer, { capture: true, passive: true });
    window.addEventListener("resize", updateTimer);
  }
  document.addEventListener("visibilitychange", updateTimer);
  updateTimer();

  return () => {
    isDisposed = true;
    clearTimer();
    observer?.disconnect();
    window.removeEventListener("scroll", updateTimer, true);
    window.removeEventListener("resize", updateTimer);
    document.removeEventListener("visibilitychange", updateTimer);
  };
}
