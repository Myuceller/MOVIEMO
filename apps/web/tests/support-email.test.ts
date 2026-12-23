import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSupportMailto, supportTopics } from "../src/app/support/topics";

test("문의 메일에는 지정한 한 명의 주소와 항목에 맞는 제목, 빈 양식만 들어간다", () => {
  const recipient = "movie+support@example.invalid";
  for (const topic of supportTopics) {
    const link = new URL(buildSupportMailto(recipient, topic));
    assert.equal(link.protocol, "mailto:");
    assert.equal(decodeURIComponent(link.pathname), recipient);
    assert.deepEqual([...link.searchParams.keys()], ["subject", "body"]);
    assert.equal(link.searchParams.get("subject"), `[무비모] ${topic.action}`);
    const body = link.searchParams.get("body");
    assert.deepEqual(body?.trim().split("\r\n\r\n"), topic.prompts.map(prompt => `• ${prompt}`));
  }
});
