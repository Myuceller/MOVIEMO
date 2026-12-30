import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { guideSteps, initialGuideState, markGuideSeen, nextGuideIndex, openGuideFrom } from "../src/onboarding/guide";
import { guideLayout } from "../src/onboarding/guide-layout";

function deviceMarkers(...files: string[]) {
  const seen = new Set(files);
  return (filename: string) => ({
    exists: seen.has(filename),
    create() {
      assert.ok(!seen.has(filename), "기존 완료 표시는 덮어쓰지 않는다");
      seen.add(filename);
    },
  });
}

test("새 기기에서만 홈 진입 시 안내를 열고, 완료와 건너뛰기 후에는 설정에서 다시 연다", () => {
  for (const action of ["next", "skip"] as const) {
    const openMarker = deviceMarkers();
    assert.equal(openGuideFrom(initialGuideState(openMarker), "home"), "open");
    assert.equal(nextGuideIndex(action === "next" ? 3 : 1, action), null);
    markGuideSeen(openMarker);
    const afterRestart = initialGuideState(openMarker);
    assert.equal(openGuideFrom(afterRestart, "home"), "closed");
    assert.equal(openGuideFrom(afterRestart, "manual"), "open");
    markGuideSeen(openMarker);
    assert.equal(initialGuideState(openMarker), "closed");
  }
});

test("기존 안내 중 하나라도 본 기기에서는 설정으로만 다시 열 수 있다", () => {
  for (const file of ["moviemo-guide-seen", "moviemo-hint-collection-seen", "moviemo-hint-rating-seen"]) {
    const state = initialGuideState(deviceMarkers(file));
    assert.equal(openGuideFrom(state, "home"), "closed");
    assert.equal(openGuideFrom(state, "manual"), "open");
  }
});

test("첫 기록은 한 번에 한 단계만 넘어가고 마지막에서 종료한다", () => {
  const english = getTranslator("en");
  assert.deepEqual(guideSteps.map(step => step.id), ["collection", "poster", "rating", "save"]);
  for (const [index, step] of guideSteps.entries()) {
    assert.equal(nextGuideIndex(index, "next"), index === 3 ? null : index + 1);
    assert.equal(nextGuideIndex(index, "back"), index === 0 ? null : index - 1);
    assert.equal(nextGuideIndex(index, "skip"), null);
    assert.doesNotMatch(english(step.title) + english(step.description), /[가-힣]/);
  }
  assert.match(english(guideSteps[3].description), /won’t be saved/);
});

test("세로·가로·태블릿의 안전 영역에서 안내와 강조 영역이 겹치지 않는다", () => {
  for (const [width, height] of [[294, 520], [367, 759], [388, 818], [520, 304], [520, 1024]]) {
    for (const step of guideSteps) {
      const { target, tip, tabSpace } = guideLayout(step.id, width, height);
      assert.ok(target.width <= width && target.top >= 0 && target.top + target.height <= height);
      assert.ok(tip.maxHeight >= 155);
      if (tip.top !== undefined) {
        assert.ok(tip.top > target.top + target.height);
        assert.ok(tip.top + tip.maxHeight <= height - tabSpace);
      } else {
        assert.ok(height - tip.bottom! < target.top);
        assert.ok(tip.bottom! + tip.maxHeight <= height);
      }
    }
  }
});

test("저장소를 읽거나 완료 표시를 만들지 못해도 앱과 수동 안내를 쓸 수 있다", () => {
  const locked = () => { throw new Error("잠김"); };
  assert.equal(initialGuideState(locked), "closed");
  assert.equal(openGuideFrom(initialGuideState(locked), "manual"), "open");
  assert.doesNotThrow(() => markGuideSeen(locked));
  const full = () => ({ exists: false, create() { throw new Error("공간 부족"); } });
  assert.equal(initialGuideState(full), "pending");
  assert.doesNotThrow(() => markGuideSeen(full));
});
