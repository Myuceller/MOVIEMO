// 방문 기록 복원에는 적용하지 않고 사용자가 직접 요청한 스크롤에만 쓴다.
export function getActionScrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
}
