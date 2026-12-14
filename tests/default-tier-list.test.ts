import assert from "node:assert/strict";
import { test } from "node:test";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { createDefaultTierListContent } from "../src/lib/default-tier-list";
import type { FilmLog } from "../src/lib/scene-store";

function createLog(movieId: string, rating: number | null, tier?: FilmLog["tier"]): FilmLog {
  return { id: movieId, userId: "owner", movieId, rating, tier, watchedOn: "2026-01-01", review: "", themes: {}, spoiler: false, createdAt: "2026-01-01" };
}

test("기본 티어표는 별점과 기존 수동 티어로 채우고 미평가 기록은 제외한다", () => {
  const catalog = movies.slice(0, 3).map(normalizeMovie);
  const content = createDefaultTierListContent(catalog, [
    createLog(catalog[0].id, 4.8),
    createLog(catalog[1].id, 4.8, "C"),
    createLog(catalog[2].id, null),
    createLog("없는 영화", 5),
  ]);
  assert.deepEqual(content.ranks.map((rank) => rank.id), ["S", "A", "B", "C", "D", "E", "F"]);
  assert.deepEqual(content.items.map((item) => item.rankId), ["S", "C"]);
  assert.equal(content.visibility, "private");
});
