import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { getRecordHintContent } from "../src/components/moviemo/record-hint-content";

test("영화 기록 안내는 화면의 버튼 이름을 사용하고 언어를 바꿔도 안내 순서를 유지한다", () => {
  const korean = getTranslator("ko");
  const english = getTranslator("en");
  const steps = ["start", "search", "rate", "save"] as const;
  for (const [index, step] of steps.entries()) {
    const original = getRecordHintContent(step, korean);
    const translated = getRecordHintContent(step, english);
    assert.equal(original.number, index + 1);
    assert.equal(translated.number, original.number);
    assert.equal(translated.icon, original.icon);
    assert.doesNotMatch([translated.title, translated.accent, translated.detail].join(" "), /[가-힣]/);
  }
  assert.equal(getRecordHintContent("start", korean).detail, "최근에 본 영화를 기록해 볼까요?\n‘영화 기록하기’를 눌러 주세요.");
  assert.ok(getRecordHintContent("start", english).detail.includes(english("영화 기록하기")));
  assert.match(getRecordHintContent("rate", english).detail, /0\.1/);
});

test("별점을 미룬 경우와 0점을 구분하고 선택한 점수를 소수점 첫째 자리까지 안내한다", () => {
  const english = getTranslator("en");
  const korean = getTranslator("ko");
  assert.match(getRecordHintContent("save", english, null).detail, /rate it later/i);
  assert.match(getRecordHintContent("save", english, 0).detail, /0\.0/);
  assert.match(getRecordHintContent("save", english, 4.7).detail, /4\.7/);
  assert.match(getRecordHintContent("save", korean, 4.7).detail, /4\.7점/);
  assert.match(getRecordHintContent("save", korean, null).detail, /나중에/);
});
