import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeMovie, type ArchiveMovie } from "../src/lib/archive-movies";
import { buildFigureCards } from "../src/lib/figure-cards";
import { buildTasteInsights } from "../src/lib/taste-insights";
import type { FilmLog } from "../src/lib/scene-model";

const movie = (id: string, genres: string[], extra: Partial<ArchiveMovie> = {}): ArchiveMovie => ({
  ...normalizeMovie({ id, title: `영화 ${id}`, originalTitle: id, year: 2020, source: "tmdb", rating: null, poster: null, description: "", genres }), ...extra,
});
const log = (movieId: string, rating: number): FilmLog => ({
  id: `${movieId}-log`, movieId, rating, userId: "guma", watchedOn: "2026-11-06", createdAt: "2026-11-06T00:00:00Z", review: "", themes: {}, spoiler: false,
});

test("분석 카드는 피규어 카드에 제목·큰 숫자·짧은 통계로 요약된다", () => {
  const movies = [movie("a", ["드라마"]), movie("b", ["드라마"]), movie("c", ["SF"])];
  const { insights } = buildTasteInsights(movies, [log("a", 5), log("b", 4), log("c", 3)], "guma");
  const cards = buildFigureCards(insights);
  assert.equal(cards.length, insights.length);
  const like = cards[insights.findIndex(item => item.id === "like")];
  assert.equal(like.label, "가장 좋아하는 장르");
  assert.equal(like.title, "드라마");
  assert.deepEqual(like.lines, ["4.5", "평균 별점 ★ 4.5", "최고작 영화 a ★5.0"]);
  const rank = cards[insights.findIndex(item => item.id === "rank")];
  assert.equal(rank.title, "좋아한 순");
  assert.deepEqual(rank.lines, ["1위 드라마"]);
});

test("장르 미리보기의 각 순위에 이름이 붙고 최고점은 한 번만 나온다", () => {
  const movies = [
    movie("a", ["음악"]), movie("b", ["음악"]), movie("c", ["로맨스"]),
    movie("d", ["로맨스"]), movie("e", ["코미디"]), movie("f", ["코미디"]),
  ];
  const ratings = [4.7, 4.7, 4.7, 4.7, 3, 3];
  const { insights } = buildTasteInsights(movies, movies.map((movie, index) => log(movie.id, ratings[index])), "guma");
  const cards = buildFigureCards(insights);
  const rank = cards[insights.findIndex(insight => insight.id === "rank")];
  assert.deepEqual(rank.lines, ["1위 음악", "2위 로맨스", "3위 코미디"]);
  const highest = cards[insights.findIndex(insight => insight.id === "best")];
  assert.equal(highest.title, "4.7점 · 4편");
  assert.deepEqual(highest.lines, ["영화 a", "영화 b", "영화 c", "외 1편"]);
});

test("분석할 근거가 부족하면 카드가 없다", () => {
  assert.deepEqual(buildFigureCards(buildTasteInsights([movie("a", ["드라마"])], [log("a", 5)], "guma").insights), []);
});
