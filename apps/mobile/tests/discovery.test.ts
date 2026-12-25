import assert from "node:assert/strict";
import { test } from "node:test";
import type { FilmLog } from "@moviemo/domain";
import type { Movie } from "@moviemo/types";
import { monthlyPreview } from "../src/discovery-model";
import { fetchFilmography, searchMembersAndMovies } from "../src/member-search-api";
import { loadCrewWorks, loadMovieDetail, loadMovies } from "../src/movie-data";
import { recommendationHistory, selectNewMovies } from "../src/recommendation-model";

function movie(id: string): Movie {
  return {
    id, title: "영화 " + id, year: 2026, originalTitle: "", poster: "https://example.test/" + id,
    rating: 4, genres: ["드라마"], source: "tmdb", description: "",
  };
}

function viewing(movieId: string, watchedOn: string, score = 4): FilmLog {
  return {
    movieId, watchedOn, id: movieId + watchedOn, rating: score, themes: { visual: score },
    createdAt: watchedOn, spoiler: false, review: "", userId: "local",
  };
}

test("이달의 장면은 재관람을 횟수에 포함하고 포스터는 중복 없이 관람일순으로 네 장만 보여준다", () => {
  const logs = [
    viewing("1", "2026-12-22"), viewing("1", "2026-12-01"), viewing("2", "2026-12-24"),
    viewing("1", "2027-01-03"), viewing("3", "2026-11-30"), viewing("4", "2026-12-05"),
    viewing("5", "2026-12-11"), viewing("6", "2026-12-02"), viewing("2", ""),
  ];
  const preview = monthlyPreview(logs, ["1", "2", "3", "4", "5", "6"].map(movie), "2026-12");
  assert.equal(preview.count, 6);
  assert.deepEqual(preview.posters.map(item => item.id), ["2", "1", "5", "4"]);
});

test("테마 순위에는 평가 전체가 보이고 3.5점 이상인 실제 영화만 제작진 추천에 쓴다", () => {
  const latest = [
    viewing("example", "", 5), viewing("1", "", 3.5), viewing("2", "", 2),
    { ...viewing("3", "", 5), themes: {} },
  ];
  const history = recommendationHistory(latest, latest.map(log => movie(log.movieId)), "visual");
  assert.deepEqual(history.seeds.map(item => item.movieId), ["1"]);
  assert.deepEqual(history.ranking.map(item => item.score), [5, 3.5, 2]);
  assert.ok(history.isSeen({ ...movie("1"), id: "duplicate" }));
  assert.equal(history.isSeen({ ...movie("1"), id: "remake", year: 2025 }), false);
});

test("새 장르 목록은 이미 봤거나 포스터가 없거나 다른 추천에 나온 영화를 빼고 하루 한 편씩 바꾼다", () => {
  const groups = [
    { genre: "SF", movies: [movie("1"), movie("2"), { ...movie("3"), poster: null }, movie("4"), movie("5")] },
    { genre: "스릴러", movies: [movie("4"), movie("6")] },
  ];
  const seen = (item: Movie) => item.id === "1";
  const picks = selectNewMovies(groups, 0, seen, ["2"]);
  assert.deepEqual(picks.map(item => item.movie.id), ["4", "6"]);
  assert.equal(selectNewMovies(groups, 1, seen, ["2"])[0].movie.id, "5");
});

test("두 화면이 같은 영화를 동시에 요청해도 한 번만 조회하고 한쪽을 닫아도 다른 화면은 결과를 받는다", async context => {
  let complete!: (value: Response) => void;
  let sharedSignal: AbortSignal | undefined;
  const request = context.mock.method(globalThis, "fetch", (_url: string, options: RequestInit) => {
    sharedSignal = options.signal ?? undefined;
    return new Promise<Response>(resolve => { complete = resolve; });
  });
  const first = new AbortController();
  const second = new AbortController();
  const detail = { baseUrl: "https://detail.test", id: "27" };
  const one = loadMovieDetail({ ...detail, signal: first.signal });
  const two = loadMovieDetail({ ...detail, signal: second.signal });
  assert.equal(request.mock.callCount(), 1);
  first.abort();
  await assert.rejects(one, /취소/);
  assert.equal(sharedSignal?.aborted, false);
  complete(Response.json({ data: movie("27") }));
  assert.equal((await two).id, "27");
  await loadMovieDetail({ ...detail, signal: second.signal });
  assert.equal(request.mock.callCount(), 1);
});

test("마지막 화면까지 떠나면 요청을 취소하고 실패 후 재시도한 결과만 재사용한다", async context => {
  const origin = "https://credits.test";
  const seed = { movieId: "17", roles: ["director" as const] };
  const first = new AbortController();
  const second = new AbortController();
  let active: AbortSignal | undefined;
  let calls = 0;
  context.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    calls++;
    active = options.signal ?? undefined;
    if (calls === 1) return new Promise<Response>((_, reject) => active?.addEventListener("abort", () => reject(new Error())));
    if (calls === 2) return Response.json({ error: { message: "오프라인" } }, { status: 503 });
    return Response.json({ data: [] });
  });
  const pending = loadCrewWorks(origin, seed, first.signal);
  first.abort();
  assert.equal(active?.aborted, true);
  await assert.rejects(pending, /취소/);
  await assert.rejects(loadCrewWorks(origin, seed, second.signal), /오프라인/);
  await loadCrewWorks(origin, seed, second.signal);
  await loadCrewWorks(origin, seed, second.signal);
  assert.equal(calls, 3);
});

test("목록은 서버·조건별로 구분해 5분간만 재사용하고 제목 검색은 완료 후 보관하지 않는다", async context => {
  let now = 0;
  context.mock.method(Date, "now", () => now);
  const urls: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    urls.push(url);
    return Response.json({ data: [] });
  });
  const request = { baseUrl: "https://list.test", query: "", page: 1, signal: new AbortController().signal };
  await loadMovies(request);
  await loadMovies(request);
  assert.equal(urls.length, 1);
  await loadMovies({ ...request, filters: { genreId: 18, year: "2026", sort: "acclaimed" } });
  assert.equal(urls[1], "https://list.test/api/movies?page=1&year=2026&genreId=18&sort=acclaimed");
  await loadMovies({ ...request, baseUrl: "https://other.test" });
  await loadMovies({ ...request, query: "무비모" });
  await loadMovies({ ...request, query: "무비모" });
  now += 300_000;
  await loadMovies(request);
  assert.equal(urls.length, 6);
});

test("통합 검색은 인증된 인물 탭과 페이지를 전달하고 출연작 조회에는 토큰을 넘기지 않는다", async context => {
  const origin = "https://search.test";
  const signal = new AbortController().signal;
  const calls: { url: URL; auth: string | null }[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    calls.push({ url: new URL(url), auth: new Headers(options.headers).get("Authorization") });
    return Response.json({});
  });
  await searchMembersAndMovies(origin, "member-token", "김 & 이", "person", 2, signal);
  await fetchFilmography(origin, 95, signal);
  assert.equal(calls[0].url.pathname, "/api/search");
  assert.deepEqual(Object.fromEntries(calls[0].url.searchParams), { q: "김 & 이", category: "person", page: "2" });
  assert.equal(calls[0].auth, "Bearer member-token");
  assert.equal(calls[1].url.href, origin + "/api/people/95");
  assert.equal(calls[1].auth, null);
});
