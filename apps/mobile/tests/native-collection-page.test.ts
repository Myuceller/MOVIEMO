import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveLog, ArchiveMovie } from "@moviemo/types";
import { collectionPage, countRecordedMovies, type CollectionItem } from "../src/archive/collection-page";
import { collectionRows } from "../src/archive/model";

function makeItem(id: string, watchedOn: string): CollectionItem {
  const movie: ArchiveMovie = {
    id, title: "영화 " + id, originalTitle: "", year: 2026, genres: [], poster: "", source: "tmdb",
    rating: 4, runtime: null, director: null, description: "", detailLoaded: false,
  };
  const log: ArchiveLog = {
    id: "view-" + id, movieId: id, rating: null, watchedOn, review: "", themes: {}, spoiler: false,
    createdAt: "2026-12-19T19:00:00.000Z",
  };
  return { movie, entries: [log], log };
}

test("재관람 때 리뷰를 생략해도 이전 리뷰와 전체 관람 이력을 함께 보여 준다", () => {
  const film = makeItem("1", "2026-10-01");
  const other = makeItem("2", "2026-10-02");
  const first = { ...film.entries[0], review: "첫 감상", createdAt: "2026-12-10" };
  const second = { ...first, id: "2", review: "다시 본 감상", watchedOn: "2026-11-01", createdAt: "2026-12-09" };
  const last = { ...first, id: "3", watchedOn: "2026-12-20", review: "", createdAt: "2026-12-20" };
  const archive = {
    catalog: [film.movie, other.movie], watchlist: [],
    logs: [first, second, last, { ...other.entries[0], review: "  \n " }],
  };
  const reviewed = collectionRows(archive, "watched", false, "reviews");
  assert.equal(countRecordedMovies(archive.logs), 2);
  assert.equal(reviewed.length, 1);
  assert.equal(reviewed[0].entries.length, 3);
  assert.equal(reviewed[0].log, second);
  assert.equal(collectionRows(archive, "recorded", false, "reviews")[0].log, first);
  const all = collectionRows(archive, "watched", false);
  assert.equal(all.length, 2);
  assert.equal(all[0].log, last);
});

test("관람일 순으로 묶을 때 같은 달 제목을 반복하지 않고 미정인 날짜를 그대로 표시한다", () => {
  const items = [makeItem("1", "2026-03-02"), makeItem("2", "2026-03-01"), makeItem("3", "")];
  const watched = collectionPage(items, "watched", 1, 10);
  assert.deepEqual(watched.rows.map(row => row.heading), [
    { title: "2026년 3월", count: 2 },
    undefined,
    { title: "관람일 미정", count: 1 },
  ]);
  assert.equal(watched.rows[2].day, "");
  const recorded = collectionPage(items, "recorded", 1, 10);
  assert.equal(recorded.rows[2].day, "2026-12-19");
  assert.deepEqual(recorded.rows[0].heading, { title: "2026년 12월", count: 3 });
  for (const order of ["rating", "count"] as const) {
    const flat = collectionPage(items, order, 1, 10);
    assert.ok(flat.rows.every(row => !row.heading));
    assert.equal(flat.rows[2].day, "");
  }
});

test("같은 달의 기록도 페이지별로 세고 마지막 영화 삭제 후에는 직전 페이지를 표시한다", () => {
  const items = Array.from({ length: 61 }, (_, index) => makeItem(String(index), "2026-12-01"));
  const last = collectionPage(items, "watched", 7, 10);
  assert.deepEqual(last.rows[0].heading, { title: "2026년 12월", count: 1 });
  assert.equal(last.start, 60);
  assert.deepEqual(last.pageNumbers, [3, 4, 5, 6, 7]);
  const previous = collectionPage(items.slice(0, 60), "watched", 7, 10);
  assert.equal(previous.currentPage, 6);
  assert.equal(previous.rows.length, 10);
  assert.deepEqual(previous.rows[0].heading, { title: "2026년 12월", count: 10 });
  assert.deepEqual(previous.pageNumbers, [2, 3, 4, 5, 6]);
});

test("20편과 50편 보기에서 결과 범위와 빈 페이지의 시작 위치를 맞춘다", () => {
  const items = Array.from({ length: 51 }, (_, index) => makeItem(String(index), "2026-12-01"));
  assert.equal(collectionPage(items, "rating", 2, 20).rows[0].movie.id, "20");
  assert.equal(collectionPage(items, "count", 2, 50).rows.length, 1);
  const empty = collectionPage([], "watched", 4, 10);
  assert.deepEqual(empty.rows, []);
  assert.equal(empty.start, 0);
  assert.equal(empty.currentPage, 1);
});
