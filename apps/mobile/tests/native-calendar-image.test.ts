import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveLog, ArchiveMovie } from "@moviemo/types";
import { summarizeCalendar } from "../src/archive/calendar-image";

function movie(id: string): ArchiveMovie {
  return {
    id, title: "영화 " + id, originalTitle: "", year: 2026, genres: [], poster: "", source: "tmdb",
    rating: 4, runtime: null, director: null, description: "", detailLoaded: false,
  };
}

function record(movieId: string, watchedOn: string, rating: number | null): ArchiveLog {
  return {
    id: movieId + watchedOn, movieId, watchedOn, rating, createdAt: watchedOn + "T10:00:00.000Z",
    review: "", themes: {}, spoiler: false,
  };
}

const month = "2026-08";
const catalog = new Map(["a", "b", "c", "d", "e"].map(id => [id, movie(id)]));

test("6주 달력은 선택한 대표 기록의 0점과 같은 날 추가 관람 수를 유지한다", () => {
  const cover = record("a", "2026-08-01", 0);
  const logs = [
    cover, record("b", "2026-08-01", 4.8), record("a", "2026-08-03", 4.8),
    record("b", "2026-08-04", 4.8), record("c", "2026-09-01", 5),
  ];
  const summary = summarizeCalendar({ month, logs, catalog, coverByDay: new Map([[cover.watchedOn, cover]]) });
  assert.equal(summary.weeks.length, 6);
  assert.equal(summary.englishMonth, "August");
  assert.equal(summary.count, 2);
  assert.deepEqual(summary.weeks[0][6], { day: 1, movie: catalog.get("a"), rating: 0, extraCount: 1 });
  assert.deepEqual(summary.top, { rating: 4.8, count: 2, movies: [catalog.get("b"), catalog.get("a")] });
});

test("최고작은 미평가만 있으면 생략하며 동점이 많으면 최근 4편과 전체 수를 제공한다", () => {
  const input = { month, catalog, coverByDay: new Map() };
  const first = record("a", "2026-08-01", null);
  assert.equal(summarizeCalendar({ ...input, logs: [first] }).top, null);
  const logs = Array.from(catalog.keys(), (id, index) => record(id, "2026-08-0" + (index + 1), 0));
  assert.equal(summarizeCalendar({ ...input, logs: [logs[0]] }).top?.movies[0].title, "영화 a");
  const { top } = summarizeCalendar({ ...input, logs });
  assert.equal(top?.count, 5);
  assert.equal(top?.rating, 0);
  assert.deepEqual(top?.movies.map(item => item.id), ["e", "d", "c", "b"]);
});
