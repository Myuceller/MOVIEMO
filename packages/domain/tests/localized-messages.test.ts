import assert from "node:assert/strict";
import { test } from "node:test";
import { getTranslator } from "@moviemo/i18n";
import { describeWatchers, formatWatchedDate } from "../src/group-watchers";
import { getPrivacyDocument, getTermsDocument } from "../src/policies";
import { getProfileTasteFacts } from "../src/social-taste";

test("영문 약관과 개인정보 처리방침에서도 문서 버전, 목차, 링크, 문의처가 유지된다", () => {
  const contact = "운영자 · support@example.com";
  for (const getDocument of [getTermsDocument, getPrivacyDocument]) {
    const original = getDocument(contact);
    const translated = getDocument(contact, "en");
    assert.notEqual(original.title, translated.title);
    assert.equal(original.documentDate, translated.documentDate);
    assert.equal(original.currentPolicy, translated.currentPolicy);
    assert.equal(original.sections.length, translated.sections.length);
    for (const [index, section] of translated.sections.entries()) {
      const source = original.sections[index];
      assert.equal(section.id, source.id);
      assert.equal(section.paragraphs.length, source.paragraphs.length);
      assert.deepEqual(section.links?.map(link => link.href), source.links?.map(link => link.href));
      assert.doesNotMatch(section.title, /[가-힣]/);
      for (const paragraph of section.paragraphs) {
        assert.doesNotMatch(paragraph.replace(contact, ""), /[가-힣]/);
      }
    }
    assert.ok(translated.sections.some(section => section.paragraphs.some(text => text.includes(contact))));
  }
});

test("친구의 공개 취향은 장르와 단위를 번역하고 비공개 기록은 계속 숨긴다", () => {
  const english = getTranslator("en");
  const taste = {
    favouriteGenres: ["액션", "SF"],
    averageRating: 0,
    topRated: { title: "친구", rating: 4.5 },
    sharedCount: 1,
  };
  const facts = getProfileTasteFacts({ profile: { canViewCollection: true }, taste }, english);
  assert.deepEqual(facts.map(fact => fact.value), [
    "Action · Sci-Fi", "0.0 stars", "친구 · 4.5 stars", "1 movie",
  ]);
  assert.deepEqual(getProfileTasteFacts({ profile: { canViewCollection: false }, taste }, english), []);
  assert.deepEqual(taste.favouriteGenres, ["액션", "SF"]);
});

test("함께 본 사람의 닉네임은 원문 그대로 두고 전체 인원과 날짜만 현지화한다", () => {
  const english = getTranslator("en");
  const members = [{ id: "one", name: "친구" }, { id: "two", name: "영화" }];
  assert.equal(describeWatchers(members.slice(0, 1), members, english), "친구");
  assert.equal(describeWatchers(members, members, english), "Everyone");
  const today = new Date(2026, 11, 1);
  const watchedAt = new Date(2026, 9, 3).toISOString();
  assert.equal(formatWatchedDate(watchedAt, today, "en"), "Oct 3");
  assert.equal(formatWatchedDate(watchedAt, today), "10월 3일");
});
