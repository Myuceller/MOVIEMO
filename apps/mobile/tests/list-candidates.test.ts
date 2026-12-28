import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveMovie, PersonalArchive } from "@moviemo/types";
import { filterCandidates, watchedCandidates } from "../src/list-candidates";
import { appendBoardMovies, getRankPosition, moveWithinRank, watchedPercentage } from "../src/list-model";

const first: ArchiveMovie = {
  id: "1", title: "첫 번째 영화", year: 2026, originalTitle: "Early Scene",
  rating: 4, description: "", source: "tmdb", genres: ["코미디"], poster: "/images/poster-placeholder.svg",
  director: null, runtime: null, detailLoaded: false,
};
const second = { ...first, id: "2", title: "나중 영화", originalTitle: "", genres: ["드라마"] };
const undated = { ...first, id: "3", title: "기억 안 남", originalTitle: "", year: null };
const base = { review: "", spoiler: false, themes: {} };
const archive: PersonalArchive = {
  catalog: [first, second, undated, { ...first, id: "4" }],
  watchlist: ["4"],
  logs: [
    { ...base, id: "a", movieId: first.id, watchedOn: "2026-02-01", createdAt: "2026-02-01T10:00:00Z", rating: 1 },
    { ...base, id: "b", movieId: second.id, watchedOn: "2026-09-01", createdAt: "2026-09-01T10:00:00Z", rating: 3 },
    { ...base, id: "c", movieId: first.id, watchedOn: "2026-07-01", createdAt: "2026-10-01T10:00:00Z", rating: 5 },
    { ...base, id: "d", movieId: undated.id, watchedOn: "", createdAt: "2026-11-01T10:00:00Z", rating: null },
  ],
};

test("본 영화 후보는 찜만 한 영화를 제외하고 재관람은 최신 기록 한 편으로 합친다", () => {
  const rows = watchedCandidates(archive, "recorded");
  assert.deepEqual(rows.map(row => row.movie.id), ["3", "1", "2"]);
  assert.deepEqual(filterCandidates(rows, "earlySCENE", "2026", "코미디").map(row => row.log.id), ["c"]);
  assert.deepEqual(filterCandidates(rows, "", "2026", "드라마").map(row => row.movie.id), ["2"]);
  assert.deepEqual(filterCandidates(rows, "", "2025", "드라마"), []);
});

test("별점과 관람일은 오름차순과 내림차순 모두 미정인 영화를 맨 끝에 둔다", () => {
  for (const order of ["rating-asc", "watched-desc"] as const) {
    assert.deepEqual(watchedCandidates(archive, order).map(row => row.movie.id), ["2", "1", "3"]);
  }
  for (const order of ["rating-desc", "watched-asc"] as const) {
    assert.deepEqual(watchedCandidates(archive, order).map(row => row.movie.id), ["1", "2", "3"]);
  }
});

test("여러 편을 한 번에 담아도 기존 등급과 메모가 남고 같은 등급 안에서만 순서를 바꾼다", () => {
  const existing = [
    { movie: first, rankId: "A", note: "기존 메모" },
    { movie: second, rankId: "B", note: "" },
  ];
  const added = appendBoardMovies(existing, [first, second, undated, undated], "A");
  assert.deepEqual(added.map(item => item.rankId), ["A", "B", "A"]);
  assert.equal(added[0].note, "기존 메모");
  assert.equal(appendBoardMovies(added, [first], null), added);
  assert.deepEqual(getRankPosition(added, added[2]), { index: 1, count: 2 });
  assert.deepEqual(moveWithinRank(added, added[2], -1).map(item => item.movie.id), ["3", "2", "1"]);
  assert.equal(moveWithinRank(added, added[1], 1), added);
  assert.deepEqual(existing.map(item => item.movie.id), ["1", "2"]);
});

test("완주하지 않은 리스트에는 반올림으로 100%를 표시하지 않는다", () => {
  assert.equal(watchedPercentage(0, 0), 0);
  assert.equal(watchedPercentage(1, 500), 1);
  assert.equal(watchedPercentage(499, 500), 99);
  assert.equal(watchedPercentage(500, 500), 100);
});
