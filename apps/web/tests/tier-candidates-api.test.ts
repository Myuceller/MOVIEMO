import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchTierCandidateBatch } from "../src/lib/api/tier-candidates";
import type { Movie, MovieListResponse } from "../src/types/movie";

test("제목·장르 검색은 빈 페이지를 건너뛰고 이어서 찾을 위치를 유지한다", async (context) => {
  const matchingMovie: Movie = {
    id: "35",
    title: "테스트 영화",
    originalTitle: "Test Film",
    year: 2026,
    genres: ["액션"],
    rating: null,
    poster: null,
    description: "",
    source: "tmdb",
  };
  const requestedPages: number[] = [];
  context.mock.method(globalThis, "fetch", async (input: string) => {
    const { searchParams } = new URL(input, "http://localhost");
    assert.equal(searchParams.get("query"), "테스트");
    assert.equal(searchParams.get("year"), "2026");
    assert.equal(searchParams.get("genreId"), "28");
    const page = Number(searchParams.get("page"));
    requestedPages.push(page);
    return Response.json({
      data: page === 5 ? [matchingMovie] : [],
      pagination: { page, totalPages: 5, totalResults: 100 },
    } satisfies MovieListResponse);
  });
  const filters = { year: "2026", genreId: 28 };
  const signal = new AbortController().signal;

  const firstBatch = await fetchTierCandidateBatch("테스트", 1, filters, signal);
  assert.deepEqual(firstBatch, { movies: [], nextPage: 4 });
  assert.deepEqual(requestedPages, [1, 2, 3]);

  const lastBatch = await fetchTierCandidateBatch("테스트", firstBatch.nextPage!, filters, signal);
  assert.deepEqual(lastBatch.movies.map((movie) => movie.id), ["35"]);
  assert.equal(lastBatch.nextPage, null);
  assert.deepEqual(requestedPages, [1, 2, 3, 4, 5]);
});
