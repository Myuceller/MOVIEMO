import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { guideSteps, initialGuideState, markGuideSeen, nextGuideIndex, openGuideFrom } from "../src/onboarding/guide";
import { currentStepOf, features, firstPhase, nextPhase } from "../src/onboarding/tour";
import { guideLayout, isSameRect } from "../src/onboarding/guide-layout";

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
    assert.equal(nextGuideIndex(action === "next" ? 4 : 1, action), null);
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
  assert.deepEqual(guideSteps.map(step => step.id), ["collection", "poster", "rating", "details", "save"]);
  for (const [index, step] of guideSteps.entries()) {
    assert.equal(nextGuideIndex(index, "next"), index === guideSteps.length - 1 ? null : index + 1);
    assert.equal(nextGuideIndex(index, "back"), index === 0 ? null : index - 1);
    assert.equal(nextGuideIndex(index, "skip"), null);
    assert.doesNotMatch(english(step.title) + english(step.description), /[가-힣]/);
  }
  assert.match(english(guideSteps[4].description), /won’t be saved/);
});

test("설명은 강조 영역과 겹치지 않게 위나 아래에 놓는다", () => {
  const height = 760;
  const top = { x: 17, y: 120, width: 360, height: 60 };
  const bottom = { x: 17, y: 660, width: 360, height: 60 };
  assert.deepEqual(guideLayout(top, height), { above: false, message: { top: 194 } });
  assert.deepEqual(guideLayout(bottom, height), { above: true, message: { bottom: 114 } });
  assert.ok(!isSameRect(null, top));
  assert.ok(isSameRect(top, { ...top, y: 120.4 }));
  assert.ok(!isSameRect(top, bottom));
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

test("기본 안내 뒤에는 더 볼지 묻고, 고른 기능을 마치면 선택 화면으로 돌아온다", () => {
  let phase = firstPhase;
  for (let step = 1; step < guideSteps.length; step++) phase = nextPhase(phase)!;
  assert.equal(currentStepOf(phase), "save");
  assert.deepEqual(nextPhase(phase), { kind: "ask" });
  assert.deepEqual(nextPhase({ kind: "feature", id: "diary", isSequential: false }), { kind: "menu" });
});

test("순서대로 둘러보면 모든 기능을 거친 뒤 끝난다", () => {
  const seen: string[] = [];
  let phase: ReturnType<typeof nextPhase> = { kind: "feature", id: features[0].id, isSequential: true };
  while (phase) {
    seen.push(currentStepOf(phase)!);
    phase = nextPhase(phase);
  }
  assert.deepEqual(seen, ["discover", "diary", "themes", "lists", "tier", "friends", "print"]);
  const english = getTranslator("en");
  for (const feature of features) {
    assert.doesNotMatch(english(feature.label) + english(feature.title) + english(feature.description), /[가-힣]/);
  }
});
