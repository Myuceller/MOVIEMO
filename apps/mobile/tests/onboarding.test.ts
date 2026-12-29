import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { guideSteps, markGuideSeen, nextGuideIndex, shouldShowGuide } from "../src/onboarding/guide";
import { getScreenHint, markHintSeen, readPendingHints, isFullCollection } from "../src/onboarding/hints";

test("첫 기록 안내는 언어를 바꿔도 선택한 별점과 게스트 안내 단계를 유지한다", () => {
  const ko = getTranslator("ko");
  const en = getTranslator("en");
  const saveStep = { name: "save", rating: 4.2 } as const;
  assert.match(getScreenHint(saveStep, ko).description, /4\.2점/);
  assert.match(getScreenHint(saveStep, en).description, /4\.2/);
  for (const step of [{ name: "collection" }, { name: "rating" }, saveStep] as const) {
    const hint = getScreenHint(step, en);
    for (const text of Object.values(hint)) {
      assert.match(text, /[A-Za-z]/);
      assert.doesNotMatch(text, /[가-힣]/);
    }
  }
  const accountGuide = guideSteps.find(step => step.id === "backup");
  assert.ok(accountGuide);
  assert.match(ko(accountGuide.description), /게스트/);
  assert.match(en(accountGuide.description), /guest/i);
});

test("예전 홈 안내를 봤어도 컬렉션과 별점 안내를 방문 순서대로 각각 한 번만 보여 준다", () => {
  for (const first of ["collection", "rating"] as const) {
    const seen = new Set(["moviemo-guide-seen"]);
    const openMarker = (filename: string) => ({
      exists: seen.has(filename),
      create() {
        assert.equal(seen.has(filename), false);
        seen.add(filename);
      },
    });
    assert.deepEqual(readPendingHints(openMarker), { collection: true, rating: true });
    markHintSeen(first, openMarker);
    markHintSeen(first, openMarker);
    const second = first === "collection" ? "rating" : "collection";
    assert.deepEqual(readPendingHints(openMarker), { [first]: false, [second]: true });
    markHintSeen(second, openMarker);
    assert.deepEqual(readPendingHints(openMarker), { collection: false, rating: false });
  }
});

test("첫 홈과 작성한 리뷰는 건너뛰고 컬렉션 전체 보기에만 추가 안내를 띄운다", () => {
  assert.equal(isFullCollection(undefined), false);
  assert.equal(isFullCollection({ tab: "discover" }), false);
  assert.equal(isFullCollection({ tab: "collection", collectionFilter: "reviews" }), false);
  assert.equal(isFullCollection({ tab: "collection" }), true);
  assert.equal(isFullCollection({ tab: "collection", collectionFilter: "all" }), true);
});

test("사용법을 건너뛰거나 끝까지 닫을 때 완료 파일은 한 번만 만든다", () => {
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
