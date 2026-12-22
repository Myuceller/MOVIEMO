import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, requestJson } from "../src/native-api";

const origin = "https://example.test";

test("기록 요청은 정해진 API에만 인증 헤더와 JSON을 전달하고 충돌 응답을 구분한다", async context => {
  const request = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, origin + "/api/archive/log");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer test");
    assert.equal(init.body, JSON.stringify({ revision: 3 }));
    return Response.json({ error: { code: "CONFLICT", message: "새로고침" } }, { status: 409 });
  });
  for (const path of ["//other.example/api/archive", "/api/../x", "/login"]) {
    await assert.rejects(requestJson(origin, path, "test"), /API/);
  }
  assert.equal(request.mock.callCount(), 0);
  await assert.rejects(
    requestJson(origin, "/api/archive/log", "test", { method: "PUT", body: { revision: 3 } }),
    (error: unknown) => error instanceof ApiError && error.status === 409 && error.code === "CONFLICT",
  );
  assert.equal(request.mock.callCount(), 1);
});

test("잘못된 프리뷰 주소에서 HTML이 와도 응답 내용을 화면에 노출하지 않는다", async context => {
  context.mock.method(globalThis, "fetch", async () => new Response("<html>login</html>"));
  await assert.rejects(requestJson(origin, "/api/archive"), (error: unknown) =>
    error instanceof ApiError && error.code === "INVALID_RESPONSE" && !error.message.includes("html"));
});
