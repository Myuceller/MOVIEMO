import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { curatedLists } from "../src/server/film-lists/curated";

test("영문 영화제와 감독 기획전은 제목, 소개, 시상식, 부문을 빠짐없이 표시한다", () => {
  const t = getTranslator("en");
  for (const list of curatedLists) {
    if (!list.award || list.id === list.award.primaryId) {
      assert.doesNotMatch(t(list.title), /[가-힣]/, list.id);
    }
    if (list.description) assert.doesNotMatch(t(list.description), /[가-힣]/, list.id);
    if (list.award) {
      assert.doesNotMatch(t(list.award.name), /[가-힣]/, list.id);
      for (const category of list.award.categories) {
        assert.doesNotMatch(t(category.label), /[가-힣]/, category.id);
      }
    }
  }
});
