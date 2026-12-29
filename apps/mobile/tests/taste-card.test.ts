import assert from "node:assert/strict";
import { test } from "node:test";
import type { FilmLog } from "@moviemo/domain";
import { buildTasteInsightsFromLatestLogs } from "@moviemo/domain/taste-insights";
import type { ArchiveMovie } from "@moviemo/types";
import { localizeTasteInsight } from "../src/taste-messages";
import { tasteCardFilms } from "../src/taste-card-model";

test("장르 순위를 좋아한 순에서 많이 본 순으로 바꾸면 해당 1위 장르의 별점 기록만 높은 순으로 보인다", () => {
  const catalog: ArchiveMovie[] = ["SF", "SF", "코미디", "코미디", "코미디", "코미디"].map((genre, index) => ({
    id: String(index), title: "영화" + index, originalTitle: "", year: 2026, genres: [genre], rating: null,
    director: null, runtime: null, detailLoaded: false, description: "", source: "tmdb", poster: "poster.jpg",
  }));
  const logs: FilmLog[] = [5, 4, 1, 3, 2, null].map((rating, index) => ({
    id: "log" + index, movieId: String(index), rating, userId: "local", watchedOn: "", createdAt: "",
    themes: {}, review: "", spoiler: false,
  }));
  const { insights } = buildTasteInsightsFromLatestLogs(catalog, logs);
  const rank = insights.find(item => item.id === "rank");
  assert.ok(rank);
  assert.deepEqual(tasteCardFilms(rank, "liked", logs, catalog).map(item => item.movie.id), ["0", "1"]);
  assert.deepEqual(tasteCardFilms(rank, "watched", logs, catalog).map(item => item.movie.id), ["3", "4", "2"]);
  const englishRank = localizeTasteInsight(rank, "en");
  assert.equal(englishRank.rank, rank.rank);
  assert.deepEqual(tasteCardFilms(englishRank, "watched", logs, catalog).map(item => item.movie.id), ["3", "4", "2"]);
  const highest = insights.find(item => item.id === "best");
  assert.ok(highest);
  assert.deepEqual(tasteCardFilms(highest, "watched", logs, catalog), highest.films);
  assert.equal(localizeTasteInsight(highest, "ko"), highest);
  const englishHighest = localizeTasteInsight(highest, "en");
  assert.equal(englishHighest.films, highest.films);
  assert.equal(englishHighest.name, "1 movie");
  assert.equal(englishHighest.films[0].movie.title, "영화0");
});
