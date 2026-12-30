import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adjacentTasteCard, discoveryStageHeight, moveTastePage, nearestTasteCard, shouldCloseTasteDeck,
  tasteDeckLayout, tastePanelOrigin, tasteSwipeDirection, type TastePageSelection,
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

test("상세는 선택한 카드 중심에서 열리고 카드 위치가 없으면 중앙에 바로 표시한다", () => {
  const panel = { x: 15, y: 65, width: 360, height: 740 };
  const card = { x: 97, y: 234, width: 196, height: 242 };
  const origin = tastePanelOrigin(card, panel);
  assert.equal(origin.x, 0);
  assert.equal(origin.y, -80);
  assert.equal(origin.scale, 196 / 360);
  assert.equal(tastePanelOrigin({ ...card, width: 340 }, panel).scale, 0.86);
  assert.deepEqual(tastePanelOrigin(undefined, panel), { x: 0, y: 0, scale: 1 });
});

test("세 장 중 첫 장에서 다음을 네 번 연속 누르면 두 번째가 열리고 사라진 기록은 넘기지 않는다", () => {
  const insights = [{ id: "rank" }, { id: "like" }, { id: "year" }];
  let page: TastePageSelection = { insightId: "rank" };
  for (let press = 0; press < 4; press++) {
    page = moveTastePage(page, insights, 1);
  }
  assert.deepEqual(page, { insightId: "like", direction: 1 });
  assert.equal(moveTastePage(page, [insights[0], insights[2]], 1), page);
  assert.deepEqual(moveTastePage(page, insights, -1), { insightId: "rank", direction: -1 });
});

test("발견 첫 화면에서 게스트 안내가 있어도 기록 버튼을 하단 탭 위에 둔다", () => {
  for (const availableHeight of [620, 660, 892]) {
    const top = 130;
    const stageHeight = discoveryStageHeight(availableHeight, top);
    assert.ok(top + stageHeight + 48 + 18 + 56 <= availableHeight - 94);
  }
  assert.equal(discoveryStageHeight(284, 140), 256);
  assert.equal(discoveryStageHeight(1350, 140), 520);
});
