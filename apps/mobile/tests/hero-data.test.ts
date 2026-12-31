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
  }, archive, taste);
  assert.deepEqual(result.cards, [{ ...cards[0], id: "best" }, { ...cards[1], id: "rank" }]);
  assert.equal(result.ratedCount, 120);
  assert.ok(!("monthlyCount" in result));
  assert.ok(!("monthPosters" in result));
  assert.deepEqual(result.ratedFilms, []);
});

test("취향 카드가 없을 때도 서버의 별점을 그대로 표시한다", () => {
  const ratedFilms = [{ id: "server", title: "다른 영화", rating: 2.5, genres: ["미스터리"] }];
  const result = buildHeroData({
    cards: [], ratedCount: 1, ratedFilms, monthlyCount: 0, monthPosters: [],
  }, archive, taste);
  assert.deepEqual(result.ratedFilms, ratedFilms);
});

test("기기 기록에서 재관람한 영화는 마지막 별점만 표시한다", () => {
  const result = buildHeroData(undefined, archive, taste);
  assert.deepEqual(result.ratedFilms, [{ id: movie.id, title: movie.title, genres: movie.genres, rating: 4 }]);
});

test("언어를 전환하면 요약 카드의 문구를 바꾸고 카드 ID는 유지한다", () => {
  const summary = {
    cards: [{ label: "장르", title: "좋아한 순", lines: ["1위 드라마"] }],
    englishCards: [{ label: "Genres", title: "By rating", lines: ["1. Drama"] }],
    insights: [{ id: "rank" }],
    ratedCount: 5,
    monthlyCount: 2,
    monthPosters: [{ id: "poster", poster: "/images/cover.png" }],
  };
  const english = buildHeroData(summary, archive, taste, "en");
  const korean = buildHeroData(summary, archive, taste, "ko");
  assert.deepEqual(english.cards, [{ ...summary.englishCards[0], id: "rank" }]);
  assert.deepEqual(korean.cards, [{ ...summary.cards[0], id: "rank" }]);
});
