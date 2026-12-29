import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchMovieDetail, fetchMovies } from "@moviemo/api-client";
import type { MovieDetail, MovieListResponse } from "@moviemo/types";

const movie: MovieDetail = {
  id: "35",
  title: "테스트 영화",
  originalTitle: "Test Film",
  year: 2026,
  genres: ["액션"],
  rating: null,
  poster: null,
  description: "",
  source: "tmdb",
  director: null,
  runtime: 100,
};

test("앱 검색은 서버 주소에 검색어와 필터를 붙이고 취소 신호와 페이지 정보를 보존한다", async (context) => {
  const signal = new AbortController().signal;
  const movies: MovieListResponse = {
    data: [movie],
    pagination: { page: 2, totalPages: 2, totalResults: 21 },
  };
  context.mock.method(globalThis, "fetch", async (input: string, options: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://moviemo.example");
    assert.equal(url.pathname, "/api/movies");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      page: "2",
      query: "영화 & 음악",
      year: "2026",
      genreId: "28",
      sort: "acclaimed",
    });
    assert.equal(options.signal, signal);
    return Response.json(movies);
  });

  const result = await fetchMovies({
    baseUrl: "https://moviemo.example/",
    query: "영화 & 음악",
    page: 2,
    signal,
    scope: "korea",
    filters: { year: "2026", genreId: 28, sort: "acclaimed" },
  });
  assert.deepEqual(result, movies);
});

test("웹에서 검색어가 없으면 같은 출처의 한국 영화 목록을 요청한다", async (context) => {
  context.mock.method(globalThis, "fetch", async (input: string) => {
    assert.equal(input, "/api/movies?page=1&scope=korea");
    return Response.json({
      data: [],
      pagination: { page: 1, totalPages: 0, totalResults: 0 },
    } satisfies MovieListResponse);
  });

  const result = await fetchMovies({
    baseUrl: "",
    query: "",
    page: 1,
    signal: new AbortController().signal,
    scope: "korea",
  });
  assert.deepEqual(result.data, []);
});

test("앱 상세 요청은 영화 ID를 경로 한 칸에 인코딩하고 영화 객체를 반환한다", async (context) => {
  context.mock.method(globalThis, "fetch", async (input: string) => {
    assert.equal(input, "https://moviemo.example/api/movies/id%2F35");
    return Response.json({ data: movie });
  });

  const detail = await fetchMovieDetail({
    baseUrl: "https://moviemo.example",
    id: "id/35",
    signal: new AbortController().signal,
  });
  assert.deepEqual(detail, movie);
});

test("영화 조회가 실패하면 서버가 보낸 오류를 호출자에게 전달한다", async (context) => {
  context.mock.method(globalThis, "fetch", async () =>
    Response.json(
      { error: { code: "INVALID_PAGE", message: "페이지 번호를 확인해 주세요." } },
      { status: 400 },
    ),
  );

  await assert.rejects(
    fetchMovies({
      baseUrl: "https://moviemo.example",
      query: "",
      page: 0,
      signal: new AbortController().signal,
    }),
    /페이지 번호를 확인해 주세요/,
  );
});

test("영어 검색과 상세에만 language를 붙이고 한국어는 이전 앱과 같은 주소를 쓴다", async context => {
  const urls: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: string) => {
    urls.push(input);
    if (input.startsWith("/api/movies?")) {
      return Response.json({ data: [movie], pagination: { page: 1, totalPages: 1, totalResults: 1 } });
    }
    return Response.json({ data: movie });
  });
  const request = { baseUrl: "", signal: new AbortController().signal };

  await fetchMovies({ ...request, query: "A & B", page: 3, language: "en" });
  await fetchMovieDetail({ ...request, id: "id/35", language: "en" });
  await fetchMovies({ ...request, query: "", page: 1, language: "ko" });
  await fetchMovieDetail({ ...request, id: "35", language: "ko" });

  assert.deepEqual(urls, [
    "/api/movies?page=3&query=A+%26+B&language=en",
    "/api/movies/id%2F35?language=en",
    "/api/movies?page=1",
    "/api/movies/35",
  ]);
});
