import assert from "node:assert/strict";
import { test } from "node:test";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { moveTierMovie } from "../src/lib/tier-board-order";
import type { TierListItem } from "../src/types/tier-list";

const makeItem = (id: string, rankId: string | null): TierListItem => ({ movie: { ...normalizeMovie(movies[0]), id }, rankId });
const items = [makeItem("a", "S"), makeItem("b", "S"), makeItem("c", "A"), makeItem("d", "A")];
const ids = (entries: TierListItem[], rankId: string | null) => entries.filter((item) => item.rankId === rankId).map((item) => item.movie.id);

test("같은 등급에서 앞뒤로 이동해도 다른 영화 순서는 유지한다", () => {
  assert.deepEqual(ids(moveTierMovie(items, "a", "S", 1), "S"), ["b", "a"]);
  assert.deepEqual(ids(moveTierMovie(items, "b", "S", 0), "S"), ["b", "a"]);
  assert.deepEqual(ids(items, "S"), ["a", "b"]);
});
test("다른 등급과 빈 미분류에 넣고 위치를 제한한다", () => {
  const moved = moveTierMovie(items, "a", "A", 1);
  assert.deepEqual(ids(moved, "A"), ["c", "a", "d"]);
  assert.deepEqual(ids(moved, "S"), ["b"]);
  assert.deepEqual(ids(moveTierMovie(items, "a", null, 50), null), ["a"]);
  assert.deepEqual(ids(moveTierMovie(items, "a", "A", -1), "A"), ["a", "c", "d"]);
  assert.equal(moveTierMovie(items, "missing", "A", 0), items);
});
