function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

// 웹과 같이 기기 너비 대신 피규어 영역의 실제 너비를 기준으로 맞춘다.
export function tasteDeckLayout(width: number) {
  const cardWidth = clamp(width * 0.55, 165, 300);
  const cardHeight = clamp(width * 0.7, 230, 320);
  const gap = clamp(width * 0.02, 12, 24);
  const railTop = 30;
  const railBottom = 40;
  return {
    cardWidth,
    cardHeight,
    gap,
    step: cardWidth + gap,
    railTop,
    railBottom,
    railHeight: cardHeight + railTop + railBottom,
    inset: Math.max(0, (width - cardWidth) / 2),
    padding: clamp(width * 0.035, 16, 27),
    titleSize: clamp(width * 0.07, 23, 39),
    // 위쪽 닫기 버튼과 아래쪽 화살표를 카드와 겹치지 않게 둔다.
    minHeight: Math.max(472, cardHeight + 196),
  };
}

export function nearestTasteCard(offset: number, step: number, count: number) {
  return clamp(Math.round(offset / step), 0, Math.max(0, count - 1));
}

export function shouldCloseTasteDeck(deltaX: number, deltaY: number) {
  return deltaY > 90 && deltaY > Math.abs(deltaX) * 1.5;
}

export function tasteSwipeDirection(deltaX: number, deltaY: number) {
  if (Math.abs(deltaX) <= 70 || Math.abs(deltaX) <= Math.abs(deltaY)) return 0;
  return deltaX < 0 ? 1 : -1;
}

export function adjacentTasteCard(index: number, direction: -1 | 1, count: number) {
  return (index + direction + count) % count;
}
