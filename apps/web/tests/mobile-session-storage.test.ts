import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createMobileSessionStorage } from "../src/lib/supabase/mobile-session-storage";

const project = "https://movie.supabase.co";
const sessionKey = "sb-movie-auth-token";
const pendingKey = sessionKey + "-pending-account";
const expiresAt = Math.floor(Date.now() / 1000) + 3600;
const guest = JSON.stringify({
  user: { id: "guest", is_anonymous: true, user_metadata: { nickname: "영화 🎬".repeat(500) } },
  access_token: "guest-access",
  refresh_token: "guest-refresh",
  expires_at: expiresAt,
});

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem(key: string, value: string) { values.set(key, value); },
    removeItem(key: string) { values.delete(key); },
  };
}

// 기기 키 저장소를 대신해 테스트마다 새 키를 만들고 실제 AES-GCM 인증과 복호화를 실행한다.
async function createTestCipher() {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return async (operation: "encrypt" | "decrypt", name: string, value: string) => {
    const additionalData = new TextEncoder().encode(name);
    if (operation === "encrypt") {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, key, new TextEncoder().encode(value));
      return Buffer.concat([iv, new Uint8Array(sealed)]).toString("base64");
    }
    const bytes = Uint8Array.from(Buffer.from(value, "base64"));
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12), additionalData }, key, bytes.slice(12),
    );
    return new TextDecoder().decode(plaintext);
  };
}

test("기존 2KB 이상 세션과 계정 연동 대기값을 암호화하고 새 WebView에서 SDK로 세션을 복원한다", async () => {
  const local = memoryStorage();
  local.setItem(sessionKey, guest);
  const cipher = await createTestCipher();
  const storage = createMobileSessionStorage(project, sessionKey, local, cipher);
  await storage.requireAvailable();
  await storage.setItem(pendingKey, "target-refresh");
  assert.equal(local.values.size, 2);
  assert.equal(local.getItem(sessionKey), null);
  for (const value of local.values.values()) {
    assert.doesNotMatch(value, /guest-access|guest-refresh|target-refresh|영화/);
  }
  const nextView = createMobileSessionStorage(project, sessionKey, local, cipher);
  const client = createClient(project, "test-key", {
    auth: { storage: nextView, storageKey: sessionKey, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async () => { throw new Error("Unexpected network"); } },
  });
  assert.equal((await client.auth.getSession()).data.session?.user.id, "guest");
  assert.equal(await nextView.getItem(sessionKey), guest);
  assert.equal(await nextView.getItem(pendingKey), "target-refresh");
  assert.equal(await createMobileSessionStorage("https://movie.other", sessionKey, local, cipher).getItem(sessionKey), null);
  nextView.removeItem(sessionKey);
  assert.equal(await storage.getItem(sessionKey), null);
  assert.equal(await storage.getItem(pendingKey), "target-refresh");
});

test("저장 실패나 손상된 세션은 빈 계정으로 간주하지 않고 원문을 유지한다", async () => {
  const local = memoryStorage();
  const cipher = await createTestCipher();
  local.setItem(sessionKey, guest);
  const disabled = { ...local, setItem() { throw new Error("guest-refresh"); } };
  const storage = createMobileSessionStorage(project, sessionKey, disabled, cipher);
  const error = { code: "session_storage_unavailable" };
  await assert.rejects(storage.requireAvailable(), error);
  assert.equal(local.getItem(sessionKey), guest);
  local.setItem(sessionKey, "not JSON");
  await assert.rejects(storage.getItem(sessionKey), error);
  assert.equal(local.getItem(sessionKey), "not JSON");

  local.setItem(sessionKey, guest);
  const valid = createMobileSessionStorage(project, sessionKey, local, cipher);
  await valid.requireAvailable();
  const wrongKey = createMobileSessionStorage(project, sessionKey, local, await createTestCipher());
  await assert.rejects(wrongKey.requireAvailable(), error);
  await assert.rejects(wrongKey.setItem(sessionKey, guest), error);
  assert.equal(await valid.getItem(sessionKey), guest);
  await valid.setItem(pendingKey, "pending");
  const [main, pending] = [...local.values.keys()];
  local.setItem(main, local.getItem(pending)!);
  await assert.rejects(valid.requireAvailable(), error);
  assert.equal(local.getItem(main), local.getItem(pending));
});

test("이전 세션은 암호문을 다시 읽을 수 있고 저장 확인이 끝나야 삭제한다", async () => {
  const local = memoryStorage();
  local.setItem(sessionKey, guest);
  const cipher = await createTestCipher();
  const disabled = createMobileSessionStorage(project, sessionKey, { ...local, setItem() {} }, cipher);
  const lostKey = createMobileSessionStorage(project, sessionKey, local, async (operation, key, value) => {
    if (operation === "decrypt") throw new Error("locked");
    return cipher(operation, key, value);
  });
  for (const storage of [disabled, lostKey]) {
    await assert.rejects(storage.requireAvailable(), { code: "session_storage_unavailable" });
    assert.equal(local.getItem(sessionKey), guest);
    assert.equal(local.values.size, 1);
  }
});

test("새 계정 생성 전 저장 가능 여부를 확인하고 확인용 값은 남기지 않는다", async () => {
  const local = memoryStorage();
  const cipher = await createTestCipher();
  const storage = createMobileSessionStorage(project, sessionKey, local, cipher);
  await storage.requireAvailable();
  assert.equal(local.values.size, 0);
  const ignored = createMobileSessionStorage(project, sessionKey, { ...local, setItem() {} }, cipher);
  await assert.rejects(ignored.requireAvailable(), { code: "session_storage_unavailable" });
});

test("다른 WebView가 로그아웃한 동안 늦게 끝난 암호화가 세션을 되살리지 않는다", async () => {
  const local = memoryStorage();
  const cipher = await createTestCipher();
  const storage = createMobileSessionStorage(project, sessionKey, local, cipher);
  await storage.setItem(sessionKey, guest);
  const refresh = storage.setItem(sessionKey, guest);
  storage.removeItem(sessionKey);
  await assert.rejects(refresh, { code: "session_storage_unavailable" });
  assert.equal(await storage.getItem(sessionKey), null);
});
