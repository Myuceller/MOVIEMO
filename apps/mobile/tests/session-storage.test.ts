import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { readSessionStorageRequest, sessionStorageReply, sharePendingKey } from "../src/session-storage";

const origin = "https://scenelog.example";
const requestId = "0123456789abcdef0123456789abcdef";
const request = {
  requestId,
  operation: "encrypt",
  project: "https://movie.supabase.co",
  key: "sb-movie-auth-token",
  value: "한글과 이모지 🎬".repeat(500),
};

test("Supabase 세션과 계정 연동 대기값만 해당 프로젝트 범위에서 처리한다", () => {
  const message = { ...request, type: "session-storage" };
  assert.deepEqual(readSessionStorageRequest(JSON.stringify(message)), request);
  const pending = { ...message, key: message.key + "-pending-account" };
  assert.equal(readSessionStorageRequest(JSON.stringify(pending))?.key, pending.key);
  for (const changes of [
    { type: "social-login" },
    { operation: "export" },
    { project: "https://other.supabase.co" },
    { project: "https://movie.supabase.co/private" },
    { key: "sb-movie-auth-token2" },
    { requestId: "random" },
    { value: "a".repeat(512 * 1024) },
  ]) {
    assert.equal(readSessionStorageRequest(JSON.stringify({ ...message, ...changes })), null);
  }
});

test("출처가 바뀌거나 하위 프레임이면 결과를 전달하지 않고, 본문은 문자열로만 전달한다", () => {
  const value = "🎬\\\"'); throw 'test'; //\u2028";
  const script = sessionStorageReply(origin, requestId, value);
  const target = new EventTarget();
  const events: string[] = [];
  target.addEventListener("scenelog-storage-result", event => {
    const detail = (event as CustomEvent).detail;
    assert.equal(detail.requestId, requestId);
    events.push(detail.value);
  });
  const window = Object.assign(target, { top: new EventTarget() });
  runInNewContext(script, { window, CustomEvent, location: { origin } });
  window.top = target;
  runInNewContext(script, { window, CustomEvent, location: { origin: origin + ".other" } });
  assert.deepEqual(events, []);
  runInNewContext(script, { window, CustomEvent, location: { origin } });
  assert.deepEqual(events, [value]);
});

test("동시에 열린 WebView는 같은 키 생성을 기다리고 다른 출처는 분리하며 잠금 오류는 재시도한다", async () => {
  const scopes: string[] = [];
  const getKey = sharePendingKey(async (scope, canCreate) => {
    scopes.push(scope);
    if (!canCreate) throw new Error("locked");
    return Symbol();
  });
  const [first, second, other] = await Promise.all([getKey(origin, true), getKey(origin, true), getKey("other", true)]);
  assert.equal(first, second);
  assert.notEqual(first, other);
  assert.deepEqual(scopes, [origin, "other"]);
  await assert.rejects(getKey(origin, false), /locked/);
  await getKey(origin, true);
  assert.deepEqual(scopes, [origin, "other", origin, origin]);
});
