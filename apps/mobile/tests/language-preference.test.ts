import assert from "node:assert/strict";
import { test } from "node:test";
import { getClientLocale, setClientLocale } from "@moviemo/i18n/store";
import { formatMonth, getAppLocale, readLanguagePreference } from "../src/language-preference";
import { fetchFilmography, searchMembersAndMovies } from "../src/member-search-api";

test("앱에 저장한 선택이 기기 언어보다 우선하며 시스템을 고르면 다시 기기를 따른다", () => {
  assert.equal(getAppLocale(readLanguagePreference(() => "ko"), "en-GB"), "ko");
  assert.equal(getAppLocale(readLanguagePreference(() => "en"), "ko-KR"), "en");
  assert.equal(getAppLocale(readLanguagePreference(() => "system"), "ko-KR"), "ko");
  assert.equal(getAppLocale(readLanguagePreference(() => null), "en-AU"), "en");
  assert.equal(getAppLocale(readLanguagePreference(() => "invalid"), "fr-FR"), "en");
  const locked = readLanguagePreference(() => { throw new Error("locked"); });
  assert.equal(getAppLocale(locked, "ko-KR"), "ko");
});

test("관람 달력은 저장한 날짜의 월을 바꾸지 않고 선택한 언어로 표시한다", () => {
  assert.equal(formatMonth("2026-01", "ko", true), "2026년 1월");
  assert.equal(formatMonth("2026-01", "en", true), "January 2026");
  assert.equal(formatMonth("2026-12", "en", false, "short"), "Dec");
});

test("영어 통합 검색과 출연작 조회는 검색어와 인증 범위를 유지하며 언어를 요청한다", async context => {
  const previousLocale = getClientLocale();
  context.after(() => setClientLocale(previousLocale));
  const origin = "https://search.test";
  const signal = new AbortController().signal;
  const requests: { url: URL; authorization: string | null }[] = [];
  context.mock.method(globalThis, "fetch", async (input: string, options: RequestInit) => {
    requests.push({ url: new URL(input), authorization: new Headers(options.headers).get("Authorization") });
    return Response.json({});
  });
  setClientLocale("en");
  await searchMembersAndMovies(origin, "test-token", "김 & Lee", "person", 2, signal);
  await fetchFilmography(origin, 95, signal);
  assert.deepEqual(Object.fromEntries(requests[0].url.searchParams), {
    q: "김 & Lee", category: "person", page: "2", language: "en",
  });
  assert.equal(requests[0].authorization, "Bearer test-token");
  assert.equal(requests[1].url.href, origin + "/api/people/95?language=en");
  assert.equal(requests[1].authorization, null);
});
