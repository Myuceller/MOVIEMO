import assert from "node:assert/strict";
import { test } from "node:test";
import { formatKoreanInteger } from "../src/lib/korean-format";
import { getTodayInSeoul } from "../src/lib/scene-model";

test("영화 편수와 원화 가격의 세 자리 구분은 기존 한국어 표기를 유지한다", () => {
  const expected = new Intl.NumberFormat("ko-KR");
  for (const value of [0, 1, 999, 1000, 1500, 20001, 999999, 1000000, 1000000001, Number.MAX_SAFE_INTEGER]) {
    assert.equal(formatKoreanInteger(value), expected.format(value));
  }
});

test("정수 편수나 가격이 아닌 값도 기존 표기와 일치한다", () => {
  for (const value of [-0, -1200, 1234.5678, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(formatKoreanInteger(value), value.toLocaleString("ko-KR"));
  }
});

test("한국 자정에 윤일과 연도가 바뀌며 이전 날짜를 재사용하지 않는다", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2024-02-28T14:59:59.999Z") });
  assert.equal(getTodayInSeoul(), "2024-02-28");
  t.mock.timers.tick(1);
  assert.equal(getTodayInSeoul(), "2024-02-29");
  t.mock.timers.setTime(Date.parse("2026-12-31T14:59:59.999Z"));
  assert.equal(getTodayInSeoul(), "2026-12-31");
  t.mock.timers.tick(1);
  assert.equal(getTodayInSeoul(), "2027-01-01");
});
