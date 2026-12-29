import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator, parseAcceptedLanguages, resolveLocale } from "../src";
import { getClientLocale, setClientLocale, subscribeLocale } from "../src/store";

test("직접 고른 언어, 브라우저 선호도, 기본 언어를 차례대로 적용한다", () => {
  const languages = parseAcceptedLanguages("en-GB;q=0.4, ko-KR;q=0.9, en;q=0, *;q=0.1");
  assert.deepEqual(languages, ["ko-KR", "en-GB"]);
  assert.equal(resolveLocale("en", languages), "en");
  assert.equal(resolveLocale("invalid", languages), "ko");
  assert.equal(resolveLocale(null, ["en-AU"]), "en");
  assert.equal(resolveLocale(null, ["fr-FR", "ko-KR"]), "ko");
  assert.equal(resolveLocale(null, ["es"]), "en");
  assert.equal(resolveLocale(null, parseAcceptedLanguages(null)), "ko");
});

test("번역이 없는 문구는 한국어로 표시하고 같은 문장의 영문 단수와 복수를 구분한다", () => {
  const english = getTranslator("en");
  const korean = getTranslator("ko");
  assert.equal(english("등록 전인 문구 {count}개", { count: 2 }), "등록 전인 문구 2개");
  assert.equal(english("{count}편", { count: 0 }), "0 movies");
  assert.equal(english("{count}편", { count: 1 }), "1 movie");
  assert.equal(english("{count}편", { count: 1300 }), "1,300 movies");
  assert.equal(korean("{count}편", { count: 1 }), "1편");
  assert.equal(english("constructor"), "constructor");
});

test("영화 제목이나 검색어에 있는 한글과 중괄호는 재번역하거나 해석하지 않는다", () => {
  const english = getTranslator("en");
  const title = "영화 검색 · {count} <안녕>";
  assert.equal(english("{title} 포스터", { title }), "Poster for " + title);
  assert.equal(english("‘{query}’ 검색 결과", { query: "설정" }), "Results for “설정”");
});

test("기기 언어 변경은 구독자에게 한 번 알리고 다른 언어의 번역 함수는 영향을 받지 않는다", () => {
  const initialLocale = getClientLocale();
  const korean = getTranslator("ko");
  const calls: string[] = [];
  const unsubscribe = subscribeLocale(() => calls.push(getClientLocale()));
  try {
    setClientLocale("en");
    setClientLocale("en");
    assert.equal(korean("영화 검색"), "영화 검색");
    assert.equal(getTranslator(getClientLocale())("영화 검색"), "Search movies");
  } finally {
    unsubscribe();
    setClientLocale(initialLocale);
  }
  assert.deepEqual(calls, ["en"]);
});
