import assert from "node:assert/strict";
import test from "node:test";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { filterTierMovieCandidates, getTierMovieFilterOptions } from "../src/lib/tier-movie-filters";

const sampleMovie = normalizeMovie(movies[0]);
const candidates = [
  { ...sampleMovie, id: "one", year: 2026, genres: ["드라마", " SF "] },
  { ...sampleMovie, id: "two", year: 2024, genres: ["드라마"] },
  { ...sampleMovie, id: "three", year: null, genres: ["SF", ""] },
];

test("연도와 장르를 함께 적용해 기존 결과 순서를 유지한다", () => {
  assert.deepEqual(filterTierMovieCandidates(candidates, { year: "2026", genre: "SF" }).map((movie) => movie.id), ["one"]);
  assert.deepEqual(filterTierMovieCandidates(candidates, { year: "", genre: "드라마" }).map((movie) => movie.id), ["one", "two"]);
  assert.deepEqual(filterTierMovieCandidates(candidates, { year: "2024", genre: "SF" }), []);
  assert.deepEqual(filterTierMovieCandidates(candidates, { year: "", genre: "" }), candidates);
});

test("필터 선택지는 중복·빈 값을 빼고 다른 결과 페이지에서도 선택 상태를 유지한다", () => {
  assert.deepEqual(getTierMovieFilterOptions(candidates, { year: "2023", genre: "코미디" }), {
    years: ["2026", "2024", "2023"],
    genres: ["드라마", "코미디", "SF"].sort((left, right) => left.localeCompare(right, "ko")),
  });
  assert.equal(getTierMovieFilterOptions([], { year: "", genre: "" }).years.length, 0);
});
