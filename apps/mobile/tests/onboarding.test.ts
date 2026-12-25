import assert from "node:assert/strict";
import { test } from "node:test";
import { guideSteps, markGuideSeen, nextGuideIndex, shouldShowGuide } from "../src/onboarding/guide";

test("처음 본 안내는 건너뛰거나 끝까지 보면 다음 실행 때 자동으로 열리지 않는다", () => {
  for (const action of ["skip", "next"] as const) {
    let createCount = 0;
    const marker = {
      exists: false,
      create() {
        createCount += 1;
        this.exists = true;
      },
    };
    const openMarker = () => marker;
    assert.equal(shouldShowGuide(openMarker), true);
    const index = action === "skip" ? 0 : guideSteps.length - 1;
    assert.equal(nextGuideIndex(index, action), null);
    markGuideSeen(openMarker);
    assert.equal(shouldShowGuide(openMarker), false);
    // 도움말을 직접 다시 열었다가 닫아도 이미 있는 파일을 덮어쓰지 않는다.
    markGuideSeen(openMarker);
    assert.equal(shouldShowGuide(openMarker), false);
    assert.equal(createCount, 1);
  }
});

test("다음과 이전을 오갈 수 있고, 첫 장에서 기기 뒤로 가기를 누르면 닫힌다", () => {
  assert.equal(nextGuideIndex(0, "next"), 1);
  assert.equal(nextGuideIndex(1, "next"), 2);
  assert.equal(nextGuideIndex(2, "back"), 1);
  assert.equal(nextGuideIndex(1, "back"), 0);
  assert.equal(nextGuideIndex(0, "back"), null);
  assert.equal(nextGuideIndex(1, "skip"), null);
});

test("저장소를 열거나 완료 표시를 만들 수 없어도 앱 진입과 안내 닫기를 막지 않는다", () => {
  const locked = () => { throw new Error("잠김"); };
  assert.equal(shouldShowGuide(locked), false);
  assert.doesNotThrow(() => markGuideSeen(locked));
  const full = () => ({ exists: false, create() { throw new Error("공간 부족"); } });
  assert.equal(shouldShowGuide(full), true);
  assert.doesNotThrow(() => markGuideSeen(full));
});
