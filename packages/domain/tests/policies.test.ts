import assert from "node:assert/strict";
import { test } from "node:test";
import { getPrivacyDocument, getTermsDocument } from "../src/policies";
import { buildSupportMailto, supportTopics } from "../src/support";
import { parseAppearanceMode } from "../src/appearance";

test("웹과 앱의 정책에서 신고·문의와 문서 내 링크가 실제 항목으로 이어진다", () => {
  const operator = "무비모 · qa@example.invalid";
  const policies = [getTermsDocument(operator), getPrivacyDocument(operator)];
  const sections = new Set(["/account/delete"]);
  const links = supportTopics.map(topic => topic.link.href);
  for (const topic of supportTopics) sections.add("/support#" + topic.id);
  for (const policy of policies) {
    assert.ok(policy.sections.some(section => section.paragraphs.some(text => text.includes(operator))));
    for (const section of policy.sections) {
      const href = "/" + policy.currentPolicy + "#" + section.id;
      assert.equal(sections.has(href), false, href);
      sections.add(href);
      for (const link of section.links ?? []) links.push(link.href);
    }
  }
  for (const link of links) assert.ok(link.startsWith("https://") || sections.has(link), link);
  const report = supportTopics.find(topic => topic.id === "reports");
  assert.ok(report);
  const mail = new URL(buildSupportMailto("qa@example.invalid", report));
  assert.equal(mail.pathname, "qa@example.invalid");
  assert.equal(mail.searchParams.get("subject"), "[무비모] 신고");
});

test("저장한 화면 모드를 복원하고 누락되거나 알 수 없는 값에는 기기 설정을 적용한다", () => {
  assert.equal(parseAppearanceMode("dark"), "dark");
  assert.equal(parseAppearanceMode("light"), "light");
  for (const value of ["system", null, "unknown"]) assert.equal(parseAppearanceMode(value), "system");
});
