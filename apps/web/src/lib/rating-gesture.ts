const TOUCH_THRESHOLD_PX = 6;

type PointerPosition = { clientX: number; clientY: number };

export function getRatingGesture(start: PointerPosition, position: PointerPosition) {
  const distanceX = Math.abs(position.clientX - start.clientX);
  const distanceY = Math.abs(position.clientY - start.clientY);
  if (Math.max(distanceX, distanceY) < TOUCH_THRESHOLD_PX) return "tap";
  return distanceX > distanceY ? "drag" : "scroll";
}

export function roundRating(value: number) {
  return Math.round(Math.min(5, Math.max(0, value)) * 10) / 10;
}

export function getPointerRating(clientX: number, bounds: { left: number; width: number }) {
  if (bounds.width <= 0) return null;
  return roundRating((clientX - bounds.left) / bounds.width * 5);
}
