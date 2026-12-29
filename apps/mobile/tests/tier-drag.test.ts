import assert from "node:assert/strict";
import { test } from "node:test";
import type { BoardEntry } from "../src/list-model";
import { findTierTarget, groupTierRows, moveTierEntry, tierPreviewSlots, tierScrollStep } from "../src/tier-drag-model";

function entry(id: string, rankId: string | null): BoardEntry {
  return {
    movie: {
      id, title: id, year: 2026, originalTitle: id, rating: 4, description: "", source: "tmdb",
      genres: [], poster: "", director: null, runtime: null, detailLoaded: false,
    },
    rankId, note: "메모 " + id,
  };
}

const ranks = ["A", "B", "C"].map(id => ({ id, name: id }));
const items = [entry("1", "A"), entry("2", "B"), entry("3", "A"), entry("4", "A"), entry("5", null)];

function movieIdsByRank(entries: BoardEntry[]) {
  return groupTierRows(ranks, entries).map(row => row.entries.map(item => item.movie.id));
}

test("같은 등급에서 앞뒤로 움직이면 출발 칸이 빠지고 다른 등급은 그대로다", () => {
  const toEnd = moveTierEntry(items, items[0], { rankId: "A", slot: 3 });
  assert.deepEqual(movieIdsByRank(toEnd), [["3", "4", "1"], ["2"], [], ["5"]]);
  const toFront = moveTierEntry(items, items[3], { rankId: "A", slot: 0 });
  assert.deepEqual(movieIdsByRank(toFront), [["4", "1", "3"], ["2"], [], ["5"]]);
  assert.deepEqual(movieIdsByRank(items), [["1", "3", "4"], ["2"], [], ["5"]]);
});

test("미분류, 다른 등급 사이, 빈 등급을 오갈 때 메모와 영화 수를 보존한다", () => {
  const fromPool = moveTierEntry(items, items[4], { rankId: "A", slot: 1 });
  assert.deepEqual(movieIdsByRank(fromPool), [["1", "5", "3", "4"], ["2"], [], []]);
  const toEmpty = moveTierEntry(fromPool, items[0], { rankId: "C", slot: 0 });
  assert.deepEqual(movieIdsByRank(toEmpty), [["5", "3", "4"], ["2"], ["1"], []]);
  const toPool = moveTierEntry(toEmpty, items[2], { rankId: null, slot: 0 });
  assert.deepEqual(movieIdsByRank(toPool), [["5", "4"], ["2"], ["1"], ["3"]]);
  assert.deepEqual(toPool.map(item => item.note).sort(), items.map(item => item.note).sort());
});

test("보드 바깥과 원래 칸에 놓거나 이미 지운 영화를 놓으면 변경하지 않는다", () => {
  assert.equal(moveTierEntry(items, items[0], null), items);
  assert.equal(moveTierEntry(items, items[0], { rankId: "A", slot: 0 }), items);
  assert.equal(moveTierEntry(items, items[0], { rankId: "A", slot: 1 }), items);
  assert.equal(moveTierEntry(items, entry("6", "B"), { rankId: null, slot: 0 }), items);
});

test("한 줄에 두 칸인 보드에서 포스터 가운데와 줄바꿈 경계, 빈 행, 보드 밖을 구분한다", () => {
  const rows = groupTierRows(ranks, items);
  const frames = new Map([
    ["A", { y: 0, height: 214, width: 220 }],
    ["C", { y: 214, height: 56, width: 220 }],
    [null, { y: 270, height: 110, width: 220 }],
  ]);
  assert.deepEqual(findTierTarget(rows, frames, 95, 25), { rankId: "A", slot: 0 });
  assert.deepEqual(findTierTarget(rows, frames, 97, 25), { rankId: "A", slot: 1 });
  assert.deepEqual(findTierTarget(rows, frames, 80, 110), { rankId: "A", slot: 2 });
  assert.deepEqual(findTierTarget(rows, frames, 210, 110), { rankId: "A", slot: 3 });
  assert.deepEqual(findTierTarget(rows, frames, 210, 214), { rankId: "C", slot: 0 });
  assert.deepEqual(findTierTarget(rows, frames, 200, 300), { rankId: null, slot: 1 });
  assert.equal(findTierTarget(rows, frames, 220, 100), null);
  assert.equal(findTierTarget(rows, frames, 50, 380), null);
});

test("두 줄짜리 행에서 미리 보이는 빈칸과 놓은 뒤의 실제 위치가 같다", () => {
  const rows = groupTierRows(ranks, items);
  const frames = new Map([["A", { y: 0, height: 214, width: 220 }]]);
  for (const moving of [items[0], items[1], items[3], items[4]]) {
    for (const slot of [0, 1, 2, 3]) {
      const target = { rankId: "A", slot };
      const preview = tierPreviewSlots(rows[0], target).filter(item => item !== moving);
      const visible = preview.map(entry => (entry ?? moving).movie.id);
      const result = movieIdsByRank(moveTierEntry(items, moving, target))[0];
      assert.deepEqual(visible, result);
      const gapIndex = preview.indexOf(null);
      for (const x of [75, 110]) {
        const drop = findTierTarget(rows, frames, x + (gapIndex % 2) * 70,
          25 + Math.floor(gapIndex / 2) * 104, { entry: moving, target });
        assert.deepEqual(movieIdsByRank(moveTierEntry(items, moving, drop))[0], visible);
      }
    }
  }
  assert.deepEqual(tierPreviewSlots(rows[2], { rankId: "C", slot: 0 }), [null]);
  assert.deepEqual(tierPreviewSlots(rows[0], null), [items[0], items[2], items[3]]);
});

test("화면 가장자리에서만 위아래로 자동 스크롤하며 화면 밖에서는 멈춘다", () => {
  assert.ok(tierScrollStep(0, 600) < tierScrollStep(35, 600));
  assert.ok(tierScrollStep(35, 600) < 0);
  assert.equal(tierScrollStep(300, 600), 0);
  assert.ok(tierScrollStep(565, 600) > 0);
  assert.equal(tierScrollStep(601, 600), 0);
});
