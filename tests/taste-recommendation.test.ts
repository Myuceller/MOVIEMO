import assert from "node:assert/strict";
import { test } from "node:test";
import { getFigureHeadArea, getFigurePosterHit } from "../src/lib/figure-poster-hit";
import type { TasteCardDetail } from "../src/lib/taste-card-details";
import { findRecommendationGenres, pickRecommendedMovies, type RecommendationGenre } from "../src/lib/taste-recommendation";
import type { Movie } from "../src/types/movie";

function insight(fields: Partial<TasteCardDetail> & Pick<TasteCardDetail, "id" | "name">): TasteCardDetail {
  return { hue: 0, label: "", big: "", sentence: "", stats: [], films: [], totalFilmCount: 0, ...fields };
}

function movie(id: string, rating: number | null, poster: string | null = `/${id}.jpg`): Movie {
  return { id, title: id, originalTitle: id, year: 2020, genres: [], rating, poster, description: "", source: "tmdb" };
}

const sf: RecommendationGenre = { name: "SF", tmdbGenreId: 878, myAverage: 4.6 };
const drama: RecommendationGenre = { name: "드라마", tmdbGenreId: 18, myAverage: 4.1 };

test("장르 순위 카드의 좋아하는 순서대로 TMDB 장르를 고르고 모르는 장르는 건너뛴다", () => {
  const genres = findRecommendationGenres([
    insight({ id: "like", name: "SF", big: "4.6" }),
    insight({ id: "rank", name: "SF", rank: {
      liked: [{ name: "SF", count: 4, average: 4.6 }, { name: "없는 장르", count: 2, average: 4.3 }, { name: "드라마", count: 5, average: 4.1 }],
      watched: [], criteria: { liked: "", watched: "" }, foot: "",
    } }),
  ]);
  assert.deepEqual(genres, [sf, drama]);
});

test("장르 순위 카드가 없으면 최애 장르 카드 하나로 추천하고, 카드가 없으면 추천하지 않는다", () => {
  assert.deepEqual(findRecommendationGenres([insight({ id: "like", name: "SF", big: "4.6" })]), [sf]);
  assert.deepEqual(findRecommendationGenres([insight({ id: "best", name: "인터스텔라" })]), []);
  assert.deepEqual(findRecommendationGenres(undefined), []);
});

test("장르 순위와 최애 장르의 0점 평균을 미평가 상태와 구분한다", () => {
  const zeroAverageGenre = { ...sf, myAverage: 0 };
  assert.deepEqual(findRecommendationGenres([
    insight({ id: "rank", name: "SF", rank: {
      liked: [{ name: "SF", count: 3, average: 0 }],
      watched: [], criteria: { liked: "", watched: "" }, foot: "",
    } }),
  ]), [zeroAverageGenre]);
  assert.deepEqual(findRecommendationGenres([
    insight({ id: "like", name: "SF", big: "0.0" }),
  ]), [zeroAverageGenre]);

  for (const missingAverage of ["", " ", "미평가", "Infinity"]) {
    assert.deepEqual(findRecommendationGenres([
      insight({ id: "like", name: "SF", big: missingAverage }),
    ]), [{ ...sf, myAverage: null }]);
  }
});

test("기록한 영화와 이미 보여준 영화, 포스터 없는 영화를 빼고 장르를 번갈아 평점순으로 고른다", () => {
  const picked = pickRecommendedMovies({
    moviesByGenre: [
      { genre: sf, movies: [movie("a", 3.5), movie("b", 4.5), movie("watched", 5), movie("shown", 4.9), movie("c", 4)] },
      { genre: drama, movies: [movie("b", 4.5), movie("d", 3.8), movie("no-poster", 5, null)] },
    ],
    watchedMovieIds: new Set(["watched"]),
    shownMovieIds: new Set(["shown"]),
  });
  assert.deepEqual(picked.map(({ movie: { id }, genre }) => [id, genre.name]), [["b", "SF"], ["d", "드라마"], ["c", "SF"]]);
});

test("말풍선 위치 계산은 탭 판정과 같은 머리 중심을 쓴다", () => {
  const phone = { width: 390, height: 520 };
  const head = getFigureHeadArea(phone);
  assert.equal(getFigurePosterHit(phone, head.centerX, head.centerY - head.diameter * 0.3), "head");
  assert.equal(getFigurePosterHit(phone, head.centerX + head.diameter * 0.6, head.centerY), null);
});
