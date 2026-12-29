import { roundRating } from "./rating-value";

interface TouchPoint {
  pageX: number;
  pageY: number;
}

// 웹과 같은 기준으로 작은 떨림과 가로 조작, 세로 스크롤을 구분한다.
const directionThreshold = 6;

export function startRatingGesture(start: TouchPoint & { locationX: number }, width: number) {
  const { pageX, pageY, locationX } = start;
  let direction: "tap" | "drag" | "scroll" | "cancelled" = "tap";

  function read(point: TouchPoint, released: boolean) {
    if (direction === "cancelled") return null;
    const deltaX = point.pageX - pageX;
    const deltaY = point.pageY - pageY;
    if (direction === "tap" && Math.max(Math.abs(deltaX), Math.abs(deltaY)) >= directionThreshold) {
      direction = Math.abs(deltaX) > Math.abs(deltaY) ? "drag" : "scroll";
    }
    if (direction === "scroll" || (!released && direction === "tap") || width <= 0) return null;
    const x = direction === "tap" ? locationX : locationX + deltaX;
    return roundRating(x / width * 5);
  }

  return {
    preview: (point: TouchPoint) => read(point, false),
    finish: (point: TouchPoint) => read(point, true),
    cancel: () => { direction = "cancelled"; },
    canYieldToScroll: () => direction !== "drag",
  };
}
