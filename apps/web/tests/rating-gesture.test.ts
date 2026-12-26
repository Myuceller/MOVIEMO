import assert from "node:assert/strict";
import { test } from "node:test";
import { getPointerRating, getRatingGesture, roundRating } from "../src/lib/rating-gesture";

const start = { clientX: 120, clientY: 300 };

test("별점 위에서 위아래로 스크롤하거나 대각선으로 밀면 별점 변경을 취소한다", () => {
  assert.equal(getRatingGesture(start, { clientX: 120, clientY: 195 }), "scroll");
  assert.equal(getRatingGesture(start, { clientX: 130, clientY: 325 }), "scroll");
  assert.equal(getRatingGesture(start, { clientX: 105, clientY: 285 }), "scroll");
});

test("가볍게 누를 때의 손떨림과 양방향 가로 드래그를 구분한다", () => {
  assert.equal(getRatingGesture(start, start), "tap");
  assert.equal(getRatingGesture(start, { clientX: 123, clientY: 295 }), "tap");
  assert.equal(getRatingGesture(start, { clientX: 114, clientY: 301 }), "drag");
  assert.equal(getRatingGesture(start, { clientX: 265, clientY: 275 }), "drag");
});

test("별점은 위치와 너비에 맞춰 0.1점 단위로 계산하고 영역 밖에서도 0~5점을 유지한다", () => {
  const bounds = { left: 20, width: 350 };
  assert.equal(getPointerRating(0, bounds), 0);
  assert.equal(getPointerRating(195, bounds), 2.5);
  assert.equal(getPointerRating(278, bounds), 3.7);
  assert.equal(getPointerRating(400, bounds), 5);
  assert.equal(getPointerRating(95, { left: 35, width: 120 }), 2.5);
  assert.equal(getPointerRating(20, { left: 20, width: 0 }), null);
});

test("숫자 입력과 키보드 조작도 같은 간격과 범위를 사용한다", () => {
  assert.equal(roundRating(4.2 + 0.1), 4.3);
  assert.equal(roundRating(4.55), 4.6);
  assert.equal(roundRating(-0.1), 0);
  assert.equal(roundRating(5.1), 5);
});
