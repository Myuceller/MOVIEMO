import assert from "node:assert/strict";
import { test } from "node:test";
import { personalTiers, ratingToTier } from "@scenelog/domain";

test("별점 경계에서는 해당 티어를 부여하고 경계 직전에는 한 단계 낮춘다", () => {
  assert.equal(ratingToTier(5), "S");
  assert.equal(ratingToTier(4.5), "S");
  assert.equal(ratingToTier(4.4), "A");
  assert.equal(ratingToTier(4), "A");
  assert.equal(ratingToTier(3.9), "B");
  assert.equal(ratingToTier(3), "B");
  assert.equal(ratingToTier(2.9), "C");
  assert.equal(ratingToTier(2), "C");
  assert.equal(ratingToTier(1.9), "D");
});

test("수동 티어 E·F를 유지하고 0점과 미평가의 기존 자동 분류는 D로 둔다", () => {
  assert.deepEqual(personalTiers, ["S", "A", "B", "C", "D", "E", "F"]);
  assert.equal(ratingToTier(0), "D");
  assert.equal(ratingToTier(null), "D");
});
