import assert from "node:assert/strict";
import { afterEach, beforeEach, test, mock } from "node:test";
import { GET as listMovies } from "../src/app/api/movies/route";
import { GET as movieDetail } from "../src/app/api/movies/[id]/route";
import { getPublicMovie } from "../src/server/movies/public-movie";
import type { MovieListResponse } from "../src/types/movie";

const originalToken = process.env.TMDB_READ_ACCESS_TOKEN;
const movie = {
  id: 157336,
  title: "인터스텔라",
  original_title: "Interstellar",
  release_date: "2014-11-05",
  overview: "우주를 향한 여정",
  poster_path: "/poster.jpg",
  vote_average: 8.6,
  vote_count: 100,
  genre_ids: [878, 18],
};
const genres = [{ id: 878, name: "SF" }, { id: 18, name: "드라마" }];
const listing = { page: 1, total_pages: 700, total_results: 14000, results: [movie] };
const details = { ...movie, genres, runtime: 169, credits: { crew: [{ job: "Director", name: "크리스토퍼 놀란" }, { job: "Writer", name: "작가" }] } };

beforeEach(() => { process.env.TMDB_READ_ACCESS_TOKEN = "test-token-never-public"; });
afterEach(() => {
  mock.restoreAll();
  if (originalToken === undefined) delete process.env.TMDB_READ_ACCESS_TOKEN;
  else process.env.TMDB_READ_ACCESS_TOKEN = originalToken;
});

function request(query = "") { return new Request(`http://localhost/api/movies${query}`); }
function mockTmdb(result: unknown = listing, genreList = genres) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push({ url, init });
    return Response.json(url.pathname.endsWith("/genre/movie/list") ? { genres: genreList } : result);
  });
  return calls;
}

test("인기 목록: 한국어 요청, 서버 인증, 장르 및 5점 평점 변환", async () => {
  const calls = mockTmdb();
  const response = await listMovies(request());
  assert.equal(response.status, 200);
  const body: MovieListResponse = await response.json();
  assert.equal(body.data[0].rating, 4.3);
  assert.equal(body.data[0].year, 2014);
  assert.equal(body.data[0].poster, "https://image.tmdb.org/t/p/w500/poster.jpg");
  assert.deepEqual(body.data[0].genres, ["SF", "드라마"]);
  assert.equal(body.data[0].source, "tmdb");
  assert.equal(body.pagination.totalPages, 500);
  assert.equal(calls.length, 2, "목록별 상세 요청 없이 목록과 장르만 조회");
  const popular = calls.find(({ url }) => url.pathname.endsWith("/movie/popular"))!;
  assert.equal(popular.url.searchParams.get("language"), "ko-KR");
  assert.equal(new Headers(popular.init?.headers).get("Authorization"), "Bearer test-token-never-public");
  assert.equal(popular.init?.next?.revalidate, 300);
  assert.ok(!JSON.stringify(body).includes("test-token"));
});

test("검색어를 URL 인코딩하고 2페이지를 조회하며 검색 결과는 캐시하지 않음", async () => {
  const calls = mockTmdb({ ...listing, page: 2 });
  const response = await listMovies(request("?query=%20%EC%98%81%ED%99%94%20%26%20%EA%BF%88%20&page=2"));
  assert.equal(response.status, 200);
  const search = calls.find(({ url }) => url.pathname.endsWith("/search/movie"))!;
  assert.equal(search.url.searchParams.get("query"), "영화 & 꿈");
  assert.equal(search.url.searchParams.get("page"), "2");
  assert.equal(search.url.searchParams.get("include_adult"), "false");
  assert.equal(search.init?.cache, "no-store");
  assert.equal((await response.json()).pagination.page, 2);
});

test("공백 검색어는 인기 영화로 처리", async () => {
  const calls = mockTmdb();
  assert.equal((await listMovies(request("?query=%20%20"))).status, 200);
  assert.ok(calls.some(({ url }) => url.pathname.endsWith("/movie/popular")));
});

test("국내 목록은 한국 공개일을 기준으로 이미 공개된 영화를 인기순으로 조회한다", async () => {
  const calls = mockTmdb({ ...listing, page: 2 });
  const response = await listMovies(request("?scope=korea&page=2"));
  assert.equal(response.status, 200);
  const discover = calls.find(({ url }) => url.pathname.endsWith("/discover/movie"));
  assert.ok(discover);
  assert.equal(discover.url.searchParams.get("region"), "KR");
  assert.equal(discover.url.searchParams.get("sort_by"), "popularity.desc");
  assert.equal(discover.url.searchParams.get("page"), "2");
  assert.equal(discover.url.searchParams.get("release_date.lte"),
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
  assert.equal(discover.init?.next?.revalidate, 300);
  assert.equal((await response.json()).pagination.page, 2);
});

test("국내 목록에서 검색해도 국내 공개 여부로 검색 결과를 제한하지 않는다", async () => {
  const calls = mockTmdb();
  assert.equal((await listMovies(request("?scope=korea&query=parasite"))).status, 200);
  const search = calls.find(({ url }) => url.pathname.endsWith("/search/movie"));
  assert.ok(search);
  assert.equal(search.url.searchParams.get("query"), "parasite");
  assert.equal(search.url.searchParams.has("region"), false);
});

test("연도와 장르를 적용한 인기 영화는 TMDB 전체 목록에서 먼저 거른다", async () => {
  const calls = mockTmdb({
    page: 1,
    total_pages: 2,
    total_results: 24,
    results: [{ ...movie, release_date: "2026-08-14" }],
  });
  const response = await listMovies(request("?scope=korea&year=2026&genreId=878"));
  assert.equal(response.status, 200);
  const discover = calls.find(({ url }) => url.pathname.endsWith("/discover/movie"));
  assert.ok(discover);
  assert.equal(discover.url.searchParams.get("primary_release_year"), "2026");
  assert.equal(discover.url.searchParams.get("with_genres"), "878");
  assert.equal(discover.url.searchParams.get("sort_by"), "popularity.desc");
  assert.equal(discover.url.searchParams.has("region"), false);
  assert.equal(discover.url.searchParams.has("release_date.lte"), false);
  const body: MovieListResponse = await response.json();
  assert.equal(body.data[0].year, 2026);
  assert.deepEqual(body.pagination, { page: 1, totalPages: 2, totalResults: 24 });
});

test("제목과 장르 검색 중 일치 항목이 없는 페이지에서도 뒤에 남은 페이지를 반환한다", async () => {
  const calls = mockTmdb({ page: 1, total_pages: 3, total_results: 42, results: [movie] });
  const response = await listMovies(request("?query=space&year=2014&genreId=28"));
  assert.equal(response.status, 200);
  const search = calls.find(({ url }) => url.pathname.endsWith("/search/movie"));
  assert.ok(search);
  assert.equal(search.url.searchParams.get("primary_release_year"), "2014");
  assert.equal(search.url.searchParams.has("with_genres"), false);
  assert.deepEqual(await response.json(), {
    data: [],
    pagination: { page: 1, totalPages: 3, totalResults: 42 },
  });
});

test("제목과 장르 검색에서 선택한 장르의 영화만 돌려준다", async () => {
  const unrelatedMovie = { ...movie, id: 2, genre_ids: [18] };
  mockTmdb({ ...listing, results: [unrelatedMovie, movie] });
  const response = await listMovies(request("?query=space&genreId=878"));
  assert.equal(response.status, 200);
  const body: MovieListResponse = await response.json();
  assert.deepEqual(body.data.map((matchingMovie) => matchingMovie.id), [String(movie.id)]);
});

test("잘못된 연도와 장르 필터 값은 외부 호출 전에 거부", async () => {
  const calls = mockTmdb();
  const invalidFilterQueries = [
    "?year=26",
    "?year=2026&year=2027",
    "?genreId=0",
    "?genreId=28%7C12",
    "?genreId=28&genreId=35",
  ];
  for (const query of invalidFilterQueries) {
    const response = await listMovies(request(query));
    assert.equal(response.status, 400, query);
    assert.equal((await response.json()).error.code, "INVALID_QUERY");
  }
  assert.equal(calls.length, 0);
});

test("잘못된 페이지, 중복 파라미터, 긴 검색어는 외부 호출 전에 거부", async () => {
  const calls = mockTmdb();
  for (const query of ["?page=0", "?page=501", "?page=1.5", "?page=NaN", "?page=1e2", "?page=", "?page=1&page=2", "?query=a&query=b", "?scope=unknown", "?scope=korea&scope=korea", `?query=${"a".repeat(101)}`]) {
    const response = await listMovies(request(query));
    assert.equal(response.status, 400, query);
    assert.equal((await response.json()).error.code, "INVALID_QUERY");
  }
  assert.equal(calls.length, 0);
});

test("토큰이 없으면 샘플 데이터를 반환하지 않고 503, 비밀정보를 노출하지 않음", async () => {
  delete process.env.TMDB_READ_ACCESS_TOKEN;
  const calls = mockTmdb();
  const response = await listMovies(request());
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "TMDB_NOT_CONFIGURED");
  assert.equal(calls.length, 0);
});

test("포스터, 개봉일, 평점, 줄거리 누락 처리", async () => {
  mockTmdb({ ...listing, results: [{ ...movie, poster_path: null, release_date: "", vote_count: 0, overview: null, genre_ids: [99999] }] });
  const body: MovieListResponse = await (await listMovies(request())).json();
  assert.equal(body.data[0].poster, null);
  assert.equal(body.data[0].year, null);
  assert.equal(body.data[0].rating, null);
  assert.deepEqual(body.data[0].genres, []);
  assert.equal(body.data[0].description, "아직 등록된 줄거리가 없습니다.");
});

test("빈 검색 결과는 정상적인 200과 빈 배열", async () => {
  mockTmdb({ page: 1, total_pages: 0, total_results: 0, results: [] });
  const response = await listMovies(request("?query=nothing"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { data: [], pagination: { page: 1, totalPages: 0, totalResults: 0 } });
});

test("영화 상세에 감독과 상영 시간을 포함", async () => {
  const calls = mockTmdb(details);
  const response = await movieDetail(new Request("http://localhost/api/movies/157336"), { params: Promise.resolve({ id: "157336" }) });
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.director, "크리스토퍼 놀란");
  assert.equal(data.runtime, 169);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.searchParams.get("append_to_response"), "credits");
});

test("음수, 소수, 경로 문자열 ID는 외부 호출 전에 거부", async () => {
  const calls = mockTmdb();
  for (const id of ["0", "-1", "1.5", "../../account", "2147483648"]) {
    const response = await movieDetail(request(), { params: Promise.resolve({ id }) });
    assert.equal(response.status, 400);
  }
  assert.equal(calls.length, 0);
});

for (const [upstream, expected, code] of [[401, 502, "TMDB_UPSTREAM_ERROR"], [500, 502, "TMDB_UPSTREAM_ERROR"], [429, 503, "TMDB_RATE_LIMITED"], [404, 404, "MOVIE_NOT_FOUND"]] as const) {
  test(`TMDB ${upstream} 응답을 ${expected}로 변환하고 원본 오류는 숨김`, async () => {
    mock.method(globalThis, "fetch", async () => Response.json({ debug: "test-token-never-public" }, { status: upstream }));
    const response = await movieDetail(request(), { params: Promise.resolve({ id: "1" }) });
    assert.equal(response.status, expected);
    const text = await response.text();
    assert.equal(JSON.parse(text).error.code, code);
    assert.ok(!text.includes("test-token"));
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  });
}

test("TMDB 응답 구조가 바뀌면 안전한 502 반환", async () => {
  mockTmdb({ unexpected: "payload" });
  const response = await listMovies(request());
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error.code, "TMDB_INVALID_RESPONSE");
});

test("잘못된 JSON 응답을 502로 처리", async () => {
  mock.method(globalThis, "fetch", async () => new Response("not json"));
  const response = await listMovies(request());
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error.code, "TMDB_INVALID_RESPONSE");
});

test("네트워크 장애를 502로 처리", async () => {
  mock.method(globalThis, "fetch", async () => { throw new TypeError("network failure"); });
  const response = await listMovies(request());
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error.code, "TMDB_UNAVAILABLE");
});

test("타임아웃을 504로 처리", async () => {
  mock.method(globalThis, "fetch", async () => { throw new DOMException("timeout", "TimeoutError"); });
  const response = await listMovies(request());
  assert.equal(response.status, 504);
  assert.equal((await response.json()).error.code, "TMDB_TIMEOUT");
});

const englishGenres = [{ id: 878, name: "Science Fiction" }, { id: 18, name: "Drama" }];
const englishMovie = { ...movie, title: "Interstellar", overview: "A journey through space" };

test("영어 목록과 검색은 제목·줄거리를 영어로 받고 국내 개봉 범위와 장르 집계 키를 유지한다", async () => {
  const calls = mockTmdb({ ...listing, results: [englishMovie] }, englishGenres);
  for (const query of ["?scope=korea&language=en", "?query=Interstellar&language=en"]) {
    const response = await listMovies(request(query));
    assert.equal(response.status, 200);
    const body: MovieListResponse = await response.json();
    assert.equal(body.data[0].title, "Interstellar");
    assert.equal(body.data[0].description, "A journey through space");
    assert.deepEqual(body.data[0].genres, ["SF", "드라마"]);
  }

  assert.equal(calls.length, 4);
  assert.ok(calls.every(({ url }) => url.searchParams.get("language") === "en-US"));
  const discover = calls.find(({ url }) => url.pathname.endsWith("/discover/movie"));
  const search = calls.find(({ url }) => url.pathname.endsWith("/search/movie"));
  assert.equal(discover?.url.searchParams.get("region"), "KR");
  assert.equal(search?.url.searchParams.has("region"), false);
  assert.equal(search?.init?.cache, "no-store");
});

test("영어 상세는 영문 감독과 원제를 보존하고 줄거리가 비었을 때 영어 안내를 준다", async () => {
  const calls = mockTmdb({
    ...details,
    title: " ",
    overview: null,
    genres: englishGenres,
    credits: { crew: [{ job: "Director", name: "Christopher Nolan" }] },
  });
  const response = await movieDetail(request("/157336?language=en"), {
    params: Promise.resolve({ id: "157336" }),
  });
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.equal(data.title, movie.original_title);
  assert.equal(data.director, "Christopher Nolan");
  assert.deepEqual(data.genres, ["SF", "드라마"]);
  assert.match(data.description, /synopsis/i);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.searchParams.get("language"), "en-US");
  assert.equal(calls[0].url.searchParams.get("append_to_response"), "credits");
});

test("영어 요청에서 외부 오류의 상태와 코드가 유지되고 설명만 영어로 보인다", async () => {
  mock.method(globalThis, "fetch", async () => Response.json({}, { status: 404 }));
  const response = await movieDetail(request("/1?language=en"), { params: Promise.resolve({ id: "1" }) });
  const { error } = await response.json();
  assert.equal(response.status, 404);
  assert.equal(error.code, "MOVIE_NOT_FOUND");
  assert.match(error.message, /movie/i);
  assert.doesNotMatch(error.message, /[가-힣]/);
});

test("빈 언어와 미지원 언어, 중복된 언어는 외부 요청 전에 거절한다", async () => {
  const calls = mockTmdb();
  for (const query of ["?language=", "?language=fr", "?language=ko&language=en"]) {
    const list = await listMovies(request(query));
    const detail = await movieDetail(request("/1" + query), { params: Promise.resolve({ id: "1" }) });
    for (const response of [list, detail]) {
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, "INVALID_QUERY");
    }
  }
  assert.equal(calls.length, 0);
});

test("영어 화면에서도 한국과 일본의 영화 개봉 필터가 독립적으로 적용된다", async () => {
  const calls = mockTmdb();
  for (const country of ["KR", "JP"]) {
    const response = await listMovies(request(`?language=en&scope=korea&region=${country}`));
    assert.equal(response.status, 200);
  }
  const queries = calls.filter(({ url }) => url.pathname.endsWith("/discover/movie"));
  assert.deepEqual(queries.map(({ url }) => url.searchParams.get("region")), ["KR", "JP"]);
  assert.ok(queries.every(({ url }) => url.searchParams.get("language") === "en-US"));
});

test("공개 상세는 한 번의 조회에서 현재 작품과 중복, 성인물, 잘못된 추천을 빼고 여섯 편만 연결한다", async () => {
  const results = [
    { id: movie.id, title: movie.title, adult: false },
    { id: 30, title: "제외", adult: true },
    { id: -1, title: "잘못된 주소", adult: false },
    { id: 40, title: "  ", adult: false },
    { id: 1, title: " First ", adult: false },
    ...Array.from({ length: 7 }, (_, index) => ({ id: index + 1, title: String(index), adult: false })),
  ];
  const calls = mockTmdb({ ...details, recommendations: { results } });
  const { relatedMovies } = await getPublicMovie(movie.id, "en");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.searchParams.get("append_to_response"), "credits,recommendations");
  assert.equal(calls[0].url.searchParams.get("language"), "en-US");
  assert.deepEqual(relatedMovies.map(item => item.id), ["1", "2", "3", "4", "5", "6"]);
  assert.equal(relatedMovies[0].title, "First");
});

test("공개 상세는 추천이 없거나 응답 형식이 달라도 본문과 감독을 유지한다", async () => {
  for (const recommendations of [undefined, { results: null }, { results: [] }]) {
    mockTmdb({ ...details, recommendations });
    const result = await getPublicMovie(movie.id, "ko");
    assert.equal(result.movie.title, movie.title);
    assert.equal(result.movie.director, "크리스토퍼 놀란");
    assert.deepEqual(result.relatedMovies, []);
    mock.restoreAll();
  }
});
