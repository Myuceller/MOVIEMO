import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMonthSummary } from "../src/lib/month-summary";
import type { FilmLog } from "../src/lib/scene-model";

function createLog(id: string, movieId: string, watchedOn: string, rating: number | null): FilmLog {
  return { id, userId: "viewer", movieId, rating, watchedOn, review: "", themes: {}, spoiler: false, createdAt: `${watchedOn}T12:00:00Z` };
}

test("달력은 1일의 요일과 그달의 날짜 수를 따른다", () => {
  const december = buildMonthSummary({ month: "2026-12", logs: [], userId: "viewer" });
  assert.equal(december.leadingBlankCount, 2);
  assert.equal(december.days.length, 31);
  assert.equal(december.movieCount, 0);
  assert.equal(december.topRating, null);
  assert.deepEqual(december.topMovieIds, []);
});

test("최고 별점이 같은 영화는 최근에 본 순서로 한 번씩만 담는다", () => {
  const summary = buildMonthSummary({
    month: "2026-12",
    userId: "viewer",
    logs: [
      createLog("1", "older", "2026-12-02", 5),
      createLog("2", "newer", "2026-12-18", 5),
      createLog("3", "older", "2026-12-09", 5),
      createLog("4", "lower", "2026-12-12", 4),
      createLog("5", "previous-month", "2026-11-30", 5),
      { ...createLog("6", "someone-else", "2026-12-20", 5), userId: "friend" },
    ],
  });
  assert.equal(summary.topRating, 5);
  assert.deepEqual(summary.topMovieIds, ["newer", "older"]);
  assert.equal(summary.movieCount, 3);
});

test("같은 날 여러 편이면 달력에서 고른 대표 기록을 쓴다", () => {
  const logs = [createLog("first", "a", "2026-12-05", null), createLog("second", "b", "2026-12-05", null)];
  const summary = buildMonthSummary({ month: "2026-12", logs, userId: "viewer", coverLogIds: { "2026-12-05": "first" } });
  assert.equal(summary.days[4].coverLog?.id, "first");
  assert.equal(summary.days[4].extraLogCount, 1);
});
