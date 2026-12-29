import assert from "node:assert/strict";
import { test } from "node:test";
import { getRequestRegion } from "../src/server/movies/region";
import { findTheatricalReleaseDate } from "../src/server/movies/release-date";

test("수동 선택이 네트워크보다 우선하고 미지정 구버전 앱은 한국을 유지한다", () => {
  const options = { headers: { "x-vercel-ip-country": "JP", "accept-language": "en" } };
  function request(query: string) {
    return new Request("https://example.com/api/movies" + query, options);
  }
  assert.equal(getRequestRegion(request("?region=auto")), "JP");
  assert.equal(getRequestRegion(request("?region=US")), "US");
  assert.equal(getRequestRegion(request("")), "KR");
  assert.equal(getRequestRegion(new Request("https://example.com/?region=auto")), "KR");
  assert.throws(() => getRequestRegion(request("?region=ZZ")));
  assert.throws(() => getRequestRegion(request("?region=KR&region=JP")));
});

test("현지 일반 개봉 중 가장 이른 날짜를 표시하고 영화제·디지털·다른 나라 날짜는 제외한다", () => {
  const data = {
    results: [
      { iso_3166_1: "US", release_dates: [
        { type: 1, release_date: "2009-02-01T00:00:00Z" },
        { type: 2, release_date: "2010-02-01T00:00:00Z" },
        { type: 3, release_date: "2025-02-01T00:00:00Z" },
        { type: 3, release_date: "2010-02-31T00:00:00Z" },
        { type: 3, release_date: "2010-03-03T00:00:00Z" },
      ] },
      { iso_3166_1: "KR", release_dates: [{ type: 2, release_date: "2011-01-08" }] },
      { iso_3166_1: "JP", release_dates: [{ type: 4, release_date: "2011-10-22" }] },
    ],
  };
  assert.equal(findTheatricalReleaseDate(data, "US"), "2010-03-03");
  assert.equal(findTheatricalReleaseDate(data, "KR"), "2011-01-08");
  assert.equal(findTheatricalReleaseDate(data, "JP"), null);
  assert.equal(findTheatricalReleaseDate(data, "GB"), null);
});
