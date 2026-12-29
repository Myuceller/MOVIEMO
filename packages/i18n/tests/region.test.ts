import assert from "node:assert/strict";
import { test } from "node:test";
import { formatReleaseDate, getRegionName, getRegionOptions, resolveRegion } from "../src/region";

test("표시 언어와 시청 국가를 따로 고르고 자동 감지를 다시 사용할 수 있다", () => {
  assert.equal(resolveRegion("US", "KR"), "US");
  assert.equal(resolveRegion("auto", "KR"), "KR");
  assert.equal(resolveRegion("ZZ", "JP"), "JP");
  assert.equal(resolveRegion(null, null), "KR");
  assert.equal(getRegionName("US", "ko"), "미국");
  assert.equal(getRegionName("JP", "en"), "Japan");
  const countries = getRegionOptions("en");
  assert.equal(new Set(countries.map(country => country.code)).size, 249);
  assert.equal(countries.length, 249);
});

test("극장 개봉일은 기기 시간대에 따라 전날로 밀리지 않는다", () => {
  assert.equal(formatReleaseDate("2024-05-14", "en"), "May 14, 2024");
  assert.match(formatReleaseDate("2024-05-14", "ko"), /14/);
});
