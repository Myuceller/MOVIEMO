import assert from "node:assert/strict";
import { test } from "node:test";
import { requestJson } from "../src/native-api";
import { reportBody, type ReportTarget } from "../src/social/safety-model";

const origin = "https://app.example";

test("신고는 프로필과 관람 기록, 그룹 글의 작성자와 대상을 구분하고 설명에 공백만 있으면 생략한다", async context => {
  const targets: ReportTarget[] = [
    { targetType: "profile", targetUserId: "person" },
    { targetType: "review", targetUserId: "author", targetId: "log" },
    { targetType: "group_post", targetUserId: "member", targetId: "778d4e83-801a-4047-93a6-a8efe596ba9c" },
  ];
  const received: unknown[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, origin + "/api/reports");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer test");
    received.push(JSON.parse(String(init.body)));
    return Response.json({ id: "report" }, { status: 201 });
  });
  for (const target of targets) {
    const body = reportBody(target, "privacy", "  ");
    await requestJson(origin, "/api/reports", "test", { method: "POST", body });
  }
  assert.deepEqual(received, targets.map(target => ({ ...target, reason: "privacy" })));
  assert.equal(reportBody(targets[0], "other", "  설명  ").details, "설명");
});

test("차단과 해제의 204 응답은 본문 없이 성공하고 권한 오류는 실패한다", async context => {
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, origin + "/api/blocks");
    requests.push(String(init.method));
    return requests.length < 3 ? new Response(null, { status: 204 }) :
      Response.json({ error: { code: "AUTH_REQUIRED" } }, { status: 401 });
  });
  const body = { userId: "member" };
  for (const method of ["POST", "DELETE"]) {
    assert.equal(await requestJson(origin, "/api/blocks", "test", { method, body }), undefined);
  }
  await assert.rejects(requestJson(origin, "/api/blocks", "test", { method: "POST", body }), { code: "AUTH_REQUIRED" });
  assert.deepEqual(requests, ["POST", "DELETE", "POST"]);
});
