import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adjacentTasteCard, nearestTasteCard, shouldCloseTasteDeck, tasteDeckLayout, tasteSwipeDirection,
} from "../src/taste-deck-layout";

test("작은 아이폰부터 넓은 화면까지 웹 비율에 맞추고 양옆의 카드와 닫기 버튼을 가리지 않는다", () => {
  for (const width of [284, 339, 354, 394, 744, 1_320]) {
    const layout = tasteDeckLayout(width);
    assert.equal(layout.cardWidth, Math.min(300, Math.max(165, width * 0.55)));
    assert.equal(layout.cardHeight, Math.min(320, Math.max(230, width * 0.7)));
    assert.ok(layout.gap >= 12 && layout.gap <= 24);
    assert.ok(layout.titleSize >= 23 && layout.titleSize <= 39);
    assert.equal(2 * layout.inset + layout.cardWidth, width);
    assert.ok(layout.inset - layout.gap > 40);
    const raisedCardTop = (layout.minHeight - layout.railHeight - 44) / 2 + layout.railTop - 5;
    assert.ok(raisedCardTop > 12 + 44);
  }
});

test("첫 카드부터 마지막까지 스크롤한 뒤 화면 중앙의 카드를 찾고 양끝 바운스를 무시한다", () => {
  const { step } = tasteDeckLayout(354);
  assert.equal(nearestTasteCard(-step, step, 3), 0);
  assert.equal(nearestTasteCard(0.49 * step, step, 3), 0);
  assert.equal(nearestTasteCard(0.51 * step, step, 3), 1);
  assert.equal(nearestTasteCard(5 * step, step, 3), 2);
});

test("웹처럼 아래로 90포인트 넘게 쓸어내릴 때 닫고 가로 넘기기와 대각선 이동은 유지한다", () => {
  assert.equal(shouldCloseTasteDeck(20, 91), true);
  assert.equal(shouldCloseTasteDeck(0, 90), false);
  assert.equal(shouldCloseTasteDeck(140, 100), false);
  assert.equal(shouldCloseTasteDeck(-90, 120), false);
  assert.equal(shouldCloseTasteDeck(15, -110), false);
});

test("취향 상세는 왼쪽으로 밀면 다음 카드, 오른쪽으로 밀면 이전 카드로 순환한다", () => {
  assert.equal(tasteSwipeDirection(-80, 14), 1);
  assert.equal(tasteSwipeDirection(85, -23), -1);
  assert.equal(adjacentTasteCard(0, 1, 3), 1);
  assert.equal(adjacentTasteCard(2, 1, 3), 0);
  assert.equal(adjacentTasteCard(0, -1, 3), 2);
});

test("세로로 읽거나 살짝 밀고 놓으면 취향 상세가 바뀌지 않는다", () => {
  assert.equal(tasteSwipeDirection(-70, 1), 0);
  assert.equal(tasteSwipeDirection(72, 72), 0);
  assert.equal(tasteSwipeDirection(-96, -141), 0);
  assert.equal(tasteSwipeDirection(18, 2), 0);
});
