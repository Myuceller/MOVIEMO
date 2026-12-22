import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { GET as loginPosters } from "../src/app/api/movies/login-posters/route";
import { getTodayInSeoul } from "../src/lib/scene-model";
import type { LoginPosterResponse } from "../src/types/login-poster";

const originalToken = process.env.TMDB_READ_ACCESS_TOKEN;
const today = getTodayInSeoul();
const oldDate = "2014-01-15";
const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

function movieFixture(movieId: number, overrides: Record<string, unknown> = {}) {
  return {
    id: movieId,
    title: `영화 ${movieId}`,
    original_title: `Movie ${movieId}`,
    release_date: oldDate,
    poster_path: `/poster${movieId}.jpg`,
    overview: "포스터 검증용 영화",
    vote_average: 7.5,
    vote_count: 100,
    genre_ids: [12, 16],
    adult: false,
    ...overrides,
  };
}

function releaseFixture(certification: string | null, releaseDate = today, type = 3) {
  return { certification, release_date: `${releaseDate}T00:00:00.000Z`, type };
}

function koreanReleases(...releases: ReturnType<typeof releaseFixture>[]) {
  return { results: [{ iso_3166_1: "KR", release_dates: releases }] };
}

type RequestCall = { url: URL; init?: RequestInit };

function mockPosterRequests({ recent, popular, releaseDatesByMovieId }: {
  recent: unknown[] | Response;
  popular: unknown[] | Response;
  releaseDatesByMovieId: Map<number, unknown>;
}) {
  const calls: RequestCall[] = [];
  let activeReleaseChecks = 0;
  let peakReleaseChecks = 0;

  mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push({ url, init });
    if (url.pathname.endsWith("/discover/movie")) {
      const listing = url.searchParams.has("release_date.gte") ? recent : popular;
      return listing instanceof Response ? listing : Response.json({ results: listing });
    }

    const movieId = Number(url.pathname.match(/\/movie\/(\d+)\/release_dates$/)?.[1]);
    if (!Number.isInteger(movieId)) throw new Error("예상하지 않은 TMDB 요청");
    activeReleaseChecks++;
    peakReleaseChecks = Math.max(peakReleaseChecks, activeReleaseChecks);
    await new Promise<void>(resolve => setImmediate(resolve));
    activeReleaseChecks--;

    const releaseDates = releaseDatesByMovieId.get(movieId);
    return releaseDates instanceof Response ? releaseDates : Response.json(releaseDates ?? { results: [] });
  });
  return { calls, getPeakReleaseChecks: () => peakReleaseChecks };
}

beforeEach(() => { process.env.TMDB_READ_ACCESS_TOKEN = "poster-test-token"; });
afterEach(() => {
  mock.restoreAll();
  if (originalToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
  else process.env.TMDB_READ_ACCESS_TOKEN = originalToken;
});

test("국내 최근 극장 개봉과 재개봉작, 인기작을 조회하고 확인된 포스터만 중복 없이 반환한다", async () => {
  const { calls } = mockPosterRequests({
    recent: [movieFixture(1), movieFixture(2), movieFixture(3)],
    popular: [movieFixture(1), movieFixture(4)],
    releaseDatesByMovieId: new Map([
      [1, koreanReleases(releaseFixture("12", oldDate), releaseFixture("12"))],
      [2, koreanReleases(releaseFixture("All", today, 2))],
      [3, koreanReleases(releaseFixture("ALL", oldDate))],
      [4, koreanReleases(releaseFixture("ALL", oldDate))],
    ]),
  });

  const response = await loginPosters();
  assert.equal(response.status, 200);
  const body: LoginPosterResponse = await response.json();
  assert.deepEqual(body.posters, [1, 2, 4].map(movieId => ({
    movieId,
    title: `영화 ${movieId}`,
    koreanRating: movieId === 1 ? "12" : "ALL",
    src: `https://image.tmdb.org/t/p/w500/poster${movieId}.jpg`,
  })));
  assert.equal(response.headers.get("Cache-Control"), "public, s-maxage=300");

  const discoveryCalls = calls.filter(call => call.url.pathname.endsWith("/discover/movie"));
  assert.equal(discoveryCalls.length, 2);
  for (const call of discoveryCalls) {
    assert.equal(call.url.searchParams.get("region"), "KR");
    assert.equal(call.url.searchParams.get("certification_country"), "KR");
    assert.equal(call.url.searchParams.get("certification.lte"), "12");
    assert.equal(call.url.searchParams.get("include_adult"), "false");
    assert.equal(call.url.searchParams.get("include_video"), "false");
    assert.equal(call.url.searchParams.get("with_release_type"), "3|2");
    assert.equal(call.url.searchParams.get("without_genres"), "27,53,80,10752");
    assert.equal(call.url.searchParams.get("release_date.lte"), today);
    assert.equal(call.url.searchParams.get("sort_by"), "popularity.desc");
    assert.equal(call.url.searchParams.has("primary_release_year"), false);
    assert.equal(call.init?.next?.revalidate, 3_600);
  }
  const recentCall = discoveryCalls.find(call => call.url.searchParams.has("release_date.gte"));
  assert.equal(recentCall?.url.searchParams.get("release_date.gte"),
    new Date(Date.parse(`${today}T00:00:00Z`) - 180 * 86_400_000).toISOString().slice(0, 10));
  const releaseCalls = calls.filter(call => call.url.pathname.endsWith("/release_dates"));
  assert.equal(releaseCalls.length, 4);
  assert.ok(releaseCalls.every(call => call.init?.next?.revalidate === 86_400));
  assert.ok(!JSON.stringify(body).includes("poster-test-token"));
});

test("성인, 장르 제외, 등급 미확인, 국내 극장 미개봉, 상충 등급과 조회 실패는 로그인 화면에서 제외한다", async () => {
  const movies = [
    movieFixture(1),
    movieFixture(2, { adult: true }),
    movieFixture(3, { adult: undefined }),
    movieFixture(4, { poster_path: "https://example.test/poster.jpg" }),
    movieFixture(5, { poster_path: "/poster.png" }),
    movieFixture(6, { genre_ids: [16, 27] }),
    movieFixture(7, { genre_ids: [12, 53] }),
    movieFixture(8, { genre_ids: [12, 80] }),
    movieFixture(9, { genre_ids: [12, 10752] }),
    movieFixture(10, { genre_ids: [] }),
    ...Array.from({ length: 14 }, (_, index) => movieFixture(index + 11)),
  ];
  const releaseDatesByMovieId = new Map<number, unknown>([
    [1, koreanReleases(releaseFixture(" All "))],
    [11, koreanReleases(releaseFixture("12"), releaseFixture("19", oldDate))],
    [12, koreanReleases(releaseFixture("12"), releaseFixture("18", oldDate))],
    [13, koreanReleases(releaseFixture("12"), releaseFixture("15", oldDate))],
    [14, koreanReleases(releaseFixture("12"), releaseFixture("Restricted", oldDate))],
    [15, koreanReleases(releaseFixture(""), releaseFixture(null))],
    [16, koreanReleases(releaseFixture("ALL", tomorrow))],
    [17, koreanReleases(releaseFixture("ALL", today, 4))],
    [18, { results: [{ iso_3166_1: "US", release_dates: [releaseFixture("ALL")] }] }],
    [19, koreanReleases(releaseFixture("12", "2025-02-30"))],
    [20, koreanReleases(releaseFixture("12", oldDate))],
    [21, new Response(null, { status: 502 })],
    [22, koreanReleases(releaseFixture("ALL"), releaseFixture("NR", oldDate))],
    [23, koreanReleases(releaseFixture("", today), releaseFixture("ALL", today, 4))],
    [24, koreanReleases(releaseFixture("ALL"), releaseFixture("12"))],
  ]);
  const { calls } = mockPosterRequests({ recent: movies, popular: [], releaseDatesByMovieId });
  const response = await loginPosters();
  const body: LoginPosterResponse = await response.json();
  assert.deepEqual(body.posters.map(poster => [poster.movieId, poster.koreanRating]), [[1, "ALL"], [24, "12"]]);

  const releaseCalls = calls.filter(call => call.url.pathname.endsWith("/release_dates"));
  assert.equal(releaseCalls.length, 15, "성인 및 장르 제외 등 목록에서 바로 판별되는 영화는 상세 조회하지 않음");
});

test("최근 영화 조회가 실패해도 검증된 인기작을 반환하고 전체 실패 시 빈 포스터를 반환한다", async () => {
  const releaseDatesByMovieId = new Map([[1, koreanReleases(releaseFixture("ALL", oldDate))]]);
  mockPosterRequests({ recent: new Response(null, { status: 503 }), popular: [movieFixture(1)], releaseDatesByMovieId });
  const response = await loginPosters();
  assert.equal((await response.json() as LoginPosterResponse).posters[0].movieId, 1);

  mock.restoreAll();
  mockPosterRequests({ recent: new Response(null, { status: 503 }), popular: new Response(null, { status: 503 }), releaseDatesByMovieId });
  const failedResponse = await loginPosters();
  assert.deepEqual(await failedResponse.json(), { posters: [] });
  assert.equal(failedResponse.headers.get("Cache-Control"), "no-store");
});

test("많은 발견 결과가 있어도 등급 확인 요청 수와 동시 요청 수를 제한한다", async () => {
  const movies = Array.from({ length: 40 }, (_, index) => movieFixture(index + 1));
  const releaseDatesByMovieId = new Map(movies.map(movie => [movie.id, koreanReleases(releaseFixture("12"))]));
  const { calls, getPeakReleaseChecks } = mockPosterRequests({
    recent: movies.slice(0, 20),
    popular: movies.slice(20),
    releaseDatesByMovieId,
  });

  const response = await loginPosters();
  const body: LoginPosterResponse = await response.json();
  assert.equal(body.posters.length, 28);
  assert.equal(calls.filter(call => call.url.pathname.endsWith("/release_dates")).length, 28);
  assert.equal(getPeakReleaseChecks(), 7);
});
