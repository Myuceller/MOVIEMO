import assert from "node:assert/strict";
import { test } from "node:test";
import { getFigurePosterHit } from "../src/lib/figure-poster-hit";

test("세로 휴대폰에서 양쪽 렌즈와 이마를 구분하고 몸통과 배경은 무시한다", () => {
  const phone = { width: 390, height: 520 };
  assert.equal(getFigurePosterHit(phone, 130, 170), "glasses");
  assert.equal(getFigurePosterHit(phone, 260, 170), "glasses");
  assert.equal(getFigurePosterHit(phone, 195, 80), "head");
  assert.equal(getFigurePosterHit(phone, 195, 360), null);
  assert.equal(getFigurePosterHit(phone, 80, 55), null);
});

test("가로 휴대폰과 좁은 데스크톱은 각각의 화면 비율로 포스터를 고른다", () => {
  const landscapePhone = { width: 640, height: 520 };
  const narrowDesktop = { width: 640, height: 640 };
  assert.equal(getFigurePosterHit(landscapePhone, 320, 160), "head");
  assert.equal(getFigurePosterHit(landscapePhone, 320, 200), "glasses");
  assert.equal(getFigurePosterHit(narrowDesktop, 320, 160), "head");
  assert.equal(getFigurePosterHit(narrowDesktop, 320, 240), "glasses");
});

test("이미지 선택 경계의 소수 픽셀과 넓은 데스크톱에서 잘린 이미지의 좌표를 따른다", () => {
  assert.equal(getFigurePosterHit({ width: 672, height: 640 }, 336, 250), "head");
  assert.equal(getFigurePosterHit({ width: 672.5, height: 640 }, 336, 250), "glasses");

  const wideDesktop = { width: 1920, height: 640 };
  assert.equal(getFigurePosterHit(wideDesktop, 960, 152), "glasses");
  assert.equal(getFigurePosterHit(wideDesktop, 960, 85), "head");
  assert.equal(getFigurePosterHit(wideDesktop, 85, 152), null);
  assert.equal(getFigurePosterHit({ width: 60, height: 520 }, -1, 170), null);
});
