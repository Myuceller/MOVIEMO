import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveLog, ArchiveMovie } from "@moviemo/types";
import { buildHeroData } from "../src/hero-data";

const movie: ArchiveMovie = {
  id: "local", title: "기기 영화", originalTitle: "", genres: ["코미디"], year: 2026,
  poster: "/images/local.png", description: "", source: "sample", rating: null,
  director: null, runtime: null, detailLoaded: false,
};
const log: ArchiveLog = {
  id: "first", movieId: movie.id, rating: 3, watchedOn: "2026-12-01", review: "", themes: {},
  spoiler: false, createdAt: "2026-12-01T07:00:00Z",
};
const rewatch = { ...log, id: "again", rating: 4, watchedOn: "2026-12-02", createdAt: "2026-12-02T07:00:00Z" };
const archive = { catalog: [movie], logs: [log, rewatch], watchlist: [] };
const taste = { latest: [rewatch], insights: [], ratedCount: 1 };

test("서버 요약의 카드 순서와 상세 ID를 연결하고 기기 기록을 합산하지 않는다", () => {
  const cards = [
    { label: "최고점", title: "만점", lines: ["영화 하나"] },
    { label: "장르", title: "좋아한 순", lines: ["1위 드라마"] },
  ];
  const result = buildHeroData({
    cards, insights: [{ id: "best" }, { id: "rank" }], ratedCount: 120,
    monthlyCount: 7, monthPosters: [{ id: "server", poster: "/images/server.png" }],
  }, archive, taste, "2026-12");
  assert.deepEqual(result.cards, [{ ...cards[0], id: "best" }, { ...cards[1], id: "rank" }]);
  assert.equal(result.ratedCount, 120);
  assert.equal(result.monthlyCount, 7);
  assert.deepEqual(result.monthPosters.map(item => item.id), ["server"]);
  assert.deepEqual(result.ratedFilms, []);
});

test("취향 카드가 없을 때도 서버의 별점과 이번 달 빈 목록을 그대로 표시한다", () => {
  const ratedFilms = [{ id: "server", title: "다른 영화", rating: 2.5, genres: ["미스터리"] }];
  const result = buildHeroData({
    cards: [], ratedCount: 1, ratedFilms, monthlyCount: 0, monthPosters: [],
  }, archive, taste, "2026-12");
  assert.deepEqual(result.ratedFilms, ratedFilms);
  assert.equal(result.monthlyCount, 0);
  assert.deepEqual(result.monthPosters, []);
});

test("비회원과 전체 기록에서는 재관람 횟수와 최근 영화별 별점을 따로 계산한다", () => {
  const result = buildHeroData(undefined, archive, taste, "2026-12");
  assert.equal(result.monthlyCount, 2);
  assert.equal(result.monthPosters.length, 1);
  assert.deepEqual(result.ratedFilms, [{ id: movie.id, title: movie.title, genres: movie.genres, rating: 4 }]);
});

test("언어를 전환하면 요약 카드와 포스터 설명을 바꾸되 카드 ID와 관람 횟수는 유지한다", () => {
  const summary = {
    cards: [{ label: "장르", title: "좋아한 순", lines: ["1위 드라마"] }],
    englishCards: [{ label: "Genres", title: "By rating", lines: ["1. Drama"] }],
    insights: [{ id: "rank" }],
    ratedCount: 5,
    monthlyCount: 2,
    monthPosters: [{ id: "poster", poster: "/images/cover.png" }],
  };
  const english = buildHeroData(summary, archive, taste, "2026-12", "en");
  const korean = buildHeroData(summary, archive, taste, "2026-12", "ko");
  assert.deepEqual(english.cards, [{ ...summary.englishCards[0], id: "rank" }]);
  assert.deepEqual(korean.cards, [{ ...summary.cards[0], id: "rank" }]);
  assert.equal(english.monthlyCount, korean.monthlyCount);
  assert.doesNotMatch(english.monthPosters[0].title, /[가-힣]/);
  assert.equal(korean.monthPosters[0].title, "영화 포스터");
});
