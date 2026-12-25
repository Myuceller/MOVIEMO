import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionStorage } from "../src/session-storage";

const project = "https://movie.supabase.co";
const key = "sb-movie-auth-token";
const text = "한글과 이모지 🎬".repeat(500);

function fixture() {
  const files = new Map<string, string>();
  let locked = false;
  const storage = createSessionStorage(project, {
    async read(key) { return files.get(key) ?? null; },
    async replace(key, value) { files.set(key, value); },
    remove(key) { files.delete(key); },
  }, async request => {
    assert.equal(request.project, project);
    if (locked) throw new Error("잠긴 기기");
    const prefix = request.key + ":";
    if (request.operation === "encrypt") return prefix + Buffer.from(request.value).toString("base64");
    if (!request.value.startsWith(prefix)) return null;
    return Buffer.from(request.value.slice(prefix.length), "base64").toString("utf8");
  });
  return { storage, files, lock() { locked = true; } };
}

test("긴 세션은 원문 없이 저장하고 키를 바꿔 놓은 항목은 빈 계정으로 취급하지 않는다", async () => {
  const { storage, files } = fixture();
  assert.equal(await storage.getItem(key), null);
  await storage.setItem(key, text);
  assert.equal(files.get(key)?.includes(text), false);
  assert.equal(await storage.getItem(key), text);
  const pending = key + "-pending-account";
  files.set(pending, files.get(key)!);
  await assert.rejects(storage.getItem(pending), { code: "session_storage_unavailable" });
  assert.ok(files.has(pending));
});

test("저장 실패 시 이전 내용을 덮어쓰거나 세션 조회 실패를 로그아웃으로 처리하지 않는다", async () => {
  const { storage, files, lock } = fixture();
  await storage.setItem(key, text);
  const previous = files.get(key);
  lock();
  await assert.rejects(storage.setItem(key, "new"), { code: "session_storage_unavailable" });
  await assert.rejects(storage.getItem(key), { code: "session_storage_unavailable" });
  assert.equal(files.get(key), previous);
});

test("동시에 요청한 토큰 갱신과 로그아웃은 순서대로 끝나고 세션이 다시 생기지 않는다", async () => {
  const { storage } = fixture();
  await Promise.all([storage.setItem(key, "first"), storage.setItem(key, "second"), storage.removeItem(key)]);
  assert.equal(await storage.getItem(key), null);
});
