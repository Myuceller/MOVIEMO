import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchWatchAvailability } from "../src/movie-detail/watch-providers";
import { loadMovies } from "../src/movie-data";

test("앱의 영화 목록 캐시는 시청 국가별로 구분하고 같은 나라의 응답만 다시 쓴다", async context => {
  const regions: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: string) => {
    const region = new URL(input).searchParams.get("region");
    regions.push(region ?? "");
    return Response.json({ data: [{ title: region }] });
  });
  const query = {
    baseUrl: "https://viewer.test",
    query: "",
    page: 1,
    signal: new AbortController().signal,
  };
  for (const region of ["US", "KR", "US"]) {
    const movies = await loadMovies({ ...query, region });
    assert.equal(movies.data[0].title, region);
  }
  assert.deepEqual(regions, ["US", "KR"]);
});

test("자동 감지한 일본 시청처의 개봉일을 읽고 선택한 나라와 다른 응답은 표시하지 않는다", async context => {
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: string) => {
    requests.push(new URL(input).searchParams.get("region") ?? "");
    return Response.json({
      region: "JP",
      theatricalReleaseDate: "2024-04-16",
      checkedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      subscriptions: [], rentals: [], purchases: [], free: [], withAds: [],
      sourceUrl: null, justWatchUrl: null,
    });
  });
  const signal = new AbortController().signal;
  const result = await fetchWatchAvailability("https://viewer.test", "42", signal, "auto");
  assert.equal(result.region, "JP");
  assert.equal(result.theatricalReleaseDate, "2024-04-16");
  await assert.rejects(fetchWatchAvailability("https://viewer.test", "42", signal, "US"), /시청 지역/);
  assert.deepEqual(requests, ["auto", "US"]);
});
