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

export function discoveryStageHeight(availableHeight: number, stageTop: number) {
  // 고정 하단 탭, 말풍선 아래 힌트, 기록 버튼까지 한 화면에 남긴다.
  const navigationSpace = 94;
  const hintHeight = 48;
  const recordButtonHeight = 56 + 18;
  return clamp(availableHeight - stageTop - navigationSpace - hintHeight - recordButtonHeight, 256, 520);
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

export interface TasteCardBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function tastePanelOrigin(card: TasteCardBounds | undefined, panel: TasteCardBounds) {
  if (!card || card.width <= 0 || card.height <= 0 || panel.width <= 0) {
    return { x: 0, y: 0, scale: 1 };
  }
  return {
    x: card.x + card.width / 2 - (panel.x + panel.width / 2),
    y: card.y + card.height / 2 - (panel.y + panel.height / 2),
    scale: Math.min(0.86, card.width / panel.width),
  };
}

export interface TastePageSelection {
  insightId?: string;
  direction?: -1 | 1;
}

// 연속 입력도 직전에 선택한 카드에서 시작하고, 분석 목록이 바뀐 경우에는 다른 카드로 넘기지 않는다.
export function moveTastePage(
  current: TastePageSelection,
  insights: readonly { id: string }[],
  direction: -1 | 1,
): TastePageSelection {
  const index = insights.findIndex(item => item.id === current.insightId);
  if (index < 0 || insights.length < 2) return current;
  const next = adjacentTasteCard(index, direction, insights.length);
  return { insightId: insights[next].id, direction };
}
