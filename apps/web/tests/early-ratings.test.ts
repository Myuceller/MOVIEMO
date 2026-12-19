import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeMovie } from "../src/lib/archive-movies";
import { buildEarlyRatings } from "../src/lib/early-ratings";
import type { FilmLog } from "../src/lib/scene-model";

const movie = (id: string) => normalizeMovie({ id, title: id, originalTitle: id, year: 2020, source: "tmdb", rating: null, poster: null, description: "", genres: ["드라마", "로맨스", "음악"] });
const log = (movieId: string, rating: number | null, watchedOn: string): FilmLog => ({
  id: movieId, movieId, rating, userId: "guma", watchedOn, createdAt: `${watchedOn}T00:00:00Z`, review: "", themes: {}, spoiler: false,
});

test("early ratings list the most recently watched rated films, up to three", () => {
  const films = ["a", "b", "c", "d", "e"].map(movie);
  const logs = [log("a", 4, "2026-01-01"), log("b", null, "2026-12-01"), log("c", 3.5, "2026-03-01"), log("d", 5, "2026-02-01"), log("e", 2, "2026-04-01"), log("gone", 5, "2026-05-01")];
  const result = buildEarlyRatings(films, logs);
  assert.deepEqual(result.map(film => film.id), ["e", "c", "d"]);
  assert.deepEqual(result[0], { id: "e", title: "e", rating: 2, genres: ["드라마", "로맨스"] });
});
