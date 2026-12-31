import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkStoredAccount, quarantineDirectory, recoveryProject, sessionDirectoryName,
} from "../src/auth/recovery";

const project = "https://movie.supabase.co";
const sessionKey = "sb-movie-auth-token";
const tokens = { access_token: "test-access", refresh_token: "test-refresh" };
const session = JSON.stringify({ ...tokens, expires_at: 1234567890, user: { id: "guest" } });
const pending = JSON.stringify({ tokens, sourceId: "guest", targetId: "member" });
const unavailable = { code: "session_storage_unavailable" };
const scope = "d".repeat(64);
const nonce = "36bd1ee4-4445-4f3b-97a4-c19d3c443deb";

function directories() {
  const active = sessionDirectoryName(scope);
  const other = sessionDirectoryName("a".repeat(64));
  const archive = active + "-backup-" + nonce;
  const files = new Map([[active, ["ciphertext", "key-marker"]], [other, ["unrelated"]]]);
  function open(name: string) {
    return {
      exists: files.has(name),
      rename(next: string) {
        const contents = files.get(name);
        if (!contents) throw new Error("missing");
        files.set(next, contents);
        files.delete(name);
      },
    };
  }
  return { active, other, archive, open, files };
}

test("기기 저장 오류나 게스트 인증 만료 시 해당 프로젝트에서만 새 로그인을 제안한다", () => {
  assert.equal(recoveryProject(unavailable, project), project);
  assert.equal(recoveryProject({ code: "guest_session_expired" }, project), project);
  assert.equal(recoveryProject(unavailable), undefined);
  for (const reason of [
    new TypeError("network error"), { code: "merge_pending" }, { code: "supabase_not_configured" },
    { code: "anonymous_provider_disabled" }, { code: "insecure_origin" }, new Error("session_storage_unavailable"),
  ]) {
    assert.equal(recoveryProject(reason, project), undefined);
  }
});

test("세션 키 유실과 손상된 세션·연동 값을 SDK가 덮어쓰기 전에 감지한다", async () => {
  await assert.rejects(checkStoredAccount({ async getItem() { throw new Error("키 유실"); } }, sessionKey), unavailable);
  for (const [current, transfer] of [
    ["not-json", null], ["{}", null], [session, "{}"], [session, "not-json"], [session, "null"],
  ]) {
    await assert.rejects(checkStoredAccount({
      async getItem(key) { return key === sessionKey ? current : transfer; },
    }, sessionKey), unavailable);
  }
  await checkStoredAccount({ async getItem() { return null; } }, sessionKey);
  await checkStoredAccount({ async getItem(key) { return key === sessionKey ? session : null; } }, sessionKey);
});

test("구버전의 계정 이전 대기값만 결과 조회를 허용하고 더 오래된 형식은 복구를 안내한다", async () => {
  const guest = JSON.stringify({ ...JSON.parse(session), user: { id: "guest", is_anonymous: true } });
  const approvedTransfer = JSON.stringify({ ...JSON.parse(pending), scope: "account" });
  for (const transfer of [null, approvedTransfer]) {
    await checkStoredAccount({
      async getItem(key) { return key === sessionKey ? guest : transfer; },
    }, sessionKey);
  }
  const legacy = { code: "legacy_guest_session" };
  await assert.rejects(checkStoredAccount({
    async getItem(key) { return key === sessionKey ? guest : pending; },
  }, sessionKey), legacy);
  assert.equal(recoveryProject(legacy, project), project);
});

test("승인 후 현재 서버와 프로젝트에 속한 폴더만 옮기고 다른 서버와 기존 암호문은 유지한다", () => {
  const { active, archive, other, files, open } = directories();
  const encrypted = files.get(active);
  quarantineDirectory(scope, nonce, open);
  assert.equal(files.get(archive), encrypted);
  assert.equal(files.has(active), false);
  assert.deepEqual(files.get(other), ["unrelated"]);
  files.set(active, ["new-session"]);
  assert.throws(() => quarantineDirectory(scope, nonce, open), unavailable);
  assert.deepEqual(files.get(active), ["new-session"]);
  assert.deepEqual(files.get(archive), ["ciphertext", "key-marker"]);
});

test("격리할 위치는 같은 상위 폴더 아래로 제한하고 경로 문자는 허용하지 않는다", () => {
  const forbidden = () => assert.fail("잘못된 경로에 접근하면 안 된다");
  assert.throws(() => quarantineDirectory("../" + scope, nonce, forbidden), unavailable);
  assert.throws(() => quarantineDirectory(scope, nonce + "/..", forbidden), unavailable);
});
