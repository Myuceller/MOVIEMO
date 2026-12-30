import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { generateKeyPair } from "jose";
import { createWithdrawalHandler } from "../src/server/account-cleanup/withdraw";
import { deleteAccountData } from "../src/server/account-cleanup/database";
import { deleteAccountAvatars } from "../src/server/account-cleanup/storage";
import { finishAccountCleanup, listPendingCleanups } from "../src/server/account-cleanup/pending";
import { appleAuthorizationCode, appleSubject, createAppleServer } from "./apple-withdrawal";
import { createCleanupDatabase } from "./cleanup-database";

const userId = "90000000-0000-4000-a000-000000000001";
const otherUserId = "90000000-0000-4000-a000-000000000002";
const sessionId = "10000000-0000-4000-a000-000000000003";
const confirmation = { expectedUserId: userId, confirmation: "회원 탈퇴" };
const authUrl = "https://withdrawal.invalid";

function withdrawalRequest(body: unknown = confirmation, session: string | null = sessionId) {
  const payload = Buffer.from(JSON.stringify({ session_id: session })).toString("base64url");
  const headers = new Headers({ "Content-Type": "application/json" });
  if (session) headers.set("Authorization", `Bearer test.${payload}.verified`);
  return new Request("https://app.invalid/api/account", {
    method: "DELETE",
    body: JSON.stringify(body),
    headers,
  });
}

async function setupWithdrawal(t: TestContext, apple?: Awaited<ReturnType<typeof createAppleServer>>) {
  const { db, pool } = await createCleanupDatabase(t, { enableAuthTriggers: true });
  await db.exec("CREATE TABLE auth.sessions(id uuid PRIMARY KEY, user_id uuid, created_at timestamptz)");
  await db.query("INSERT INTO auth.users(id) VALUES ($1), ($2)", [userId, otherUserId]);
  await db.query("INSERT INTO auth.sessions VALUES ($1, $2, now())", [sessionId, userId]);
  await db.query("INSERT INTO moviemo.archive_owners(user_id) VALUES ($1), ($2)", [userId, otherUserId]);
  for (const [name, value] of Object.entries({
    NEXT_PUBLIC_SUPABASE_URL: authUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    SUPABASE_SECRET_KEY: "test-admin",
    KAKAO_ADMIN_KEY: "test-kakao",
    ...apple?.environment,
  })) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }

  const actions: string[] = [];
  const state = {
    appleUserId: apple ? userId : "",
    guest: false,
    kakao: false, kakaoId: 123, authDeleted: false, retainAuth: false,
    storageAvailable: true, avatarRemoved: false, retainAvatar: false,
  };
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === "https://appleid.apple.com") {
      actions.push(url.pathname);
      assert.ok(apple);
      return apple.respond(request);
    }
    const user = {
      is_anonymous: state.guest,
      id: userId,
      created_at: "2026-12-24T00:00:00Z",
      app_metadata: { provider: state.kakao ? "kakao" : "email" },
      user_metadata: { id: "999" },
      identities: state.kakao ? [{ provider: "kakao", user_id: userId, id: "123" }] : [],
    };
    if (state.appleUserId) {
      user.identities.push({ provider: "apple", user_id: state.appleUserId, id: appleSubject });
    }
    if (url.href === "https://kapi.kakao.com/v1/user/unlink") {
      assert.equal(request.method, "POST");
      assert.equal(request.headers.get("Authorization"), "KakaoAK test-kakao");
      assert.equal(await request.text(), "target_id_type=user_id&target_id=123");
      actions.push("unlink");
      return Response.json({ id: state.kakaoId });
    }
    assert.equal(url.origin, authUrl);
    if (url.pathname === "/auth/v1/user") return Response.json(user);
    if (url.pathname === "/auth/v1/admin/users/" + userId) {
      if (request.method === "DELETE") {
        actions.push("delete-auth");
        if (!state.retainAuth) {
          await db.query("DELETE FROM auth.users WHERE id = $1", [userId]);
          state.authDeleted = true;
        }
        return Response.json({});
      }
      if (state.authDeleted) {
        return Response.json({ error_code: "user_not_found", msg: "gone" }, { status: 404 });
      }
      return Response.json(user);
    }
    if (url.pathname === "/storage/v1/bucket/profile-avatars") {
      return Response.json({ id: state.storageAvailable ? "profile-avatars" : "unknown" });
    }
    if (url.pathname === "/storage/v1/object/list/profile-avatars") {
      assert.equal((await request.json()).prefix, userId);
      return Response.json(state.avatarRemoved ? [] : [{ id: "1", name: "a.webp" }]);
    }
    if (request.method === "DELETE" && url.pathname === "/storage/v1/object/profile-avatars") {
      assert.deepEqual((await request.json()).prefixes, [userId + "/a.webp"]);
      actions.push("delete-avatar");
      state.avatarRemoved = !state.retainAvatar;
      return Response.json([]);
    }
    throw new Error(`Unexpected request ${request.method} ${url.pathname}`);
  });
  const withdraw = createWithdrawalHandler(() => pool);
  const owners = async () => (await db.query("SELECT user_id FROM moviemo.archive_owners ORDER BY user_id")).rows;
  return { db, pool, withdraw, state, actions, owners };
}

test("본인 확인, 현재 세션의 로그인 시각, 사진 저장소를 검사한 후에만 탈퇴한다", async t => {
  const { db, pool, withdraw, state, actions, owners } = await setupWithdrawal(t);
  assert.equal((await withdraw(withdrawalRequest(confirmation, null))).status, 401);
  assert.equal((await withdraw(withdrawalRequest({ ...confirmation, confirmation: "" }))).status, 400);
  assert.equal((await withdraw(withdrawalRequest({ ...confirmation, userId: otherUserId }))).status, 400);
  assert.equal((await withdraw(withdrawalRequest({ ...confirmation, expectedUserId: otherUserId }))).status, 409);
  await db.query("UPDATE auth.sessions SET user_id = $1", [otherUserId]);
  assert.equal((await withdraw(withdrawalRequest())).status, 403);
  await db.query("UPDATE auth.sessions SET user_id = $1, created_at = now() - interval '16 minutes'", [userId]);
  const stale = await withdraw(withdrawalRequest());
  assert.equal((await stale.json()).error.code, "REAUTHENTICATION_REQUIRED");
  await db.exec("UPDATE auth.sessions SET created_at = now()");
  state.storageAvailable = false;
  assert.equal((await withdraw(withdrawalRequest())).status, 500);
  assert.deepEqual(actions, []);
  assert.deepEqual(await listPendingCleanups(pool), []);

  state.storageAvailable = true;
  state.kakao = true;
  await db.exec(`
    CREATE ROLE incomplete_cleanup;
    GRANT USAGE ON SCHEMA auth, moviemo TO incomplete_cleanup;
    GRANT SELECT ON ALL TABLES IN SCHEMA auth, moviemo TO incomplete_cleanup;
    SET ROLE incomplete_cleanup`);
  const denied = await withdraw(withdrawalRequest());
  assert.equal((await denied.json()).error.code, "CLEANUP_UNAVAILABLE");
  assert.deepEqual(actions, []);
  await db.exec("RESET ROLE");
  state.kakaoId = 999;
  const mismatch = await withdraw(withdrawalRequest());
  assert.equal((await mismatch.json()).error.code, "KAKAO_UNLINK_FAILED");
  assert.deepEqual(actions, ["unlink"]);
  assert.deepEqual(await listPendingCleanups(pool), []);

  state.kakaoId = 123;
  const response = await withdraw(withdrawalRequest());
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(actions, ["unlink", "unlink", "delete-auth", "delete-avatar"]);
  assert.deepEqual(await owners(), [{ user_id: otherUserId }]);
  assert.deepEqual(await listPendingCleanups(pool), []);
  await assert.rejects(
    db.query("INSERT INTO moviemo.archive_owners(user_id) VALUES ($1)", [userId]),
    { code: "23503" },
  );
});

test("Apple 연결 계정도 인증 코드를 보내지 않는 기존 앱에서는 기존 탈퇴 절차를 유지한다", async t => {
  const { withdraw, state, actions } = await setupWithdrawal(t);
  state.appleUserId = userId;
  assert.equal((await withdraw(withdrawalRequest())).status, 204);
  assert.deepEqual(actions, ["delete-auth", "delete-avatar"]);
});

test("탈퇴할 회원과 Apple 계정이 일치하고 연결이 해제된 후에만 인증과 기록을 삭제한다", async t => {
  const apple = await createAppleServer();
  const { db, pool, withdraw, state, actions, owners } = await setupWithdrawal(t, apple);
  const body = { ...confirmation, appleAuthorizationCode, appleBundleId: "com.myuceller.moviemo" };

  async function expectFailure(code: string, expectedActions: string[]) {
    const response = await withdraw(withdrawalRequest(body));
    const result = await response.json();
    assert.equal(result.error.code, code);
    assert.doesNotMatch(JSON.stringify(result), /private-|one-time-code/);
    assert.deepEqual(actions.splice(0), expectedActions);
    assert.deepEqual(await listPendingCleanups(pool), []);
    assert.equal((await owners()).length, 2);
  }

  const unknownClient = await withdraw(withdrawalRequest({ ...body, appleBundleId: "other-app" }));
  assert.equal(unknownClient.status, 400);
  assert.deepEqual(actions, []);
  body.appleAuthorizationCode = " ";
  await expectFailure("APPLE_AUTHORIZATION_INVALID", []);
  body.appleAuthorizationCode = appleAuthorizationCode;
  body.expectedUserId = otherUserId;
  await expectFailure("ACCOUNT_CHANGED", []);
  body.expectedUserId = userId;
  await db.exec("UPDATE auth.sessions SET created_at = now() - interval '16 minutes'");
  await expectFailure("REAUTHENTICATION_REQUIRED", []);
  await db.exec("UPDATE auth.sessions SET created_at = now()");
  state.appleUserId = "";
  await expectFailure("APPLE_ACCOUNT_MISMATCH", []);
  state.appleUserId = otherUserId;
  await expectFailure("APPLE_ACCOUNT_MISMATCH", []);
  state.appleUserId = userId;
  delete process.env.APPLE_PRIVATE_KEY;
  await expectFailure("APPLE_UNLINK_UNAVAILABLE", []);
  process.env.APPLE_PRIVATE_KEY = apple.environment.APPLE_PRIVATE_KEY;

  apple.state.tokenStatus = 400;
  await expectFailure("APPLE_UNLINK_FAILED", ["/auth/token"]);
  apple.state.tokenStatus = 200;
  apple.state.subject = "another-apple-user";
  await expectFailure("APPLE_ACCOUNT_MISMATCH", ["/auth/token", "/auth/keys"]);
  apple.state.subject = appleSubject;
  const validClaims = { ...apple.state };
  const wrongKey = await generateKeyPair("RS256");
  for (const invalidToken of [
    { signingKey: wrongKey.privateKey },
    { audience: "another-app" },
    { issuer: "another-issuer" },
    { expiresIn: "-1m" },
  ]) {
    Object.assign(apple.state, validClaims, invalidToken);
    await expectFailure("APPLE_UNLINK_FAILED", ["/auth/token"]);
  }
  Object.assign(apple.state, validClaims);
  apple.state.revokeStatus = 503;
  await expectFailure("APPLE_UNLINK_FAILED", ["/auth/token", "/auth/revoke"]);
  // 구버전 요청은 번들 ID가 없다. 구버전용 토큰까지 검증하되 해제 실패 시 원본을 보존한다.
  apple.state.clientId = "com.myuceller.scenelog";
  apple.state.audience = apple.state.clientId;
  const legacyResponse = await withdraw(withdrawalRequest({ ...confirmation, appleAuthorizationCode }));
  assert.equal(legacyResponse.status, 503);
  assert.deepEqual(actions.splice(0), ["/auth/token", "/auth/revoke"]);
  assert.equal((await owners()).length, 2);

  Object.assign(apple.state, validClaims);
  apple.state.revokeStatus = 200;
  assert.equal((await withdraw(withdrawalRequest(body))).status, 204);
  assert.deepEqual(actions, ["/auth/token", "/auth/revoke", "delete-auth", "delete-avatar"]);
  assert.deepEqual(await owners(), [{ user_id: otherUserId }]);
  assert.deepEqual(await listPendingCleanups(pool), []);
});

test("인증 삭제가 불확실하면 앱 기록을 지우지 않고 사진 정리가 실패하면 재처리 대상으로 남긴다", async t => {
  const { db, pool, withdraw, state, actions, owners } = await setupWithdrawal(t);
  state.retainAuth = true;
  const uncertain = await withdraw(withdrawalRequest());
  assert.equal(uncertain.status, 503);
  assert.equal((await uncertain.json()).error.code, "DELETION_UNCERTAIN");
  assert.equal((await listPendingCleanups(pool))[0].has_active_auth, true);
  assert.equal((await owners()).length, 2);
  assert.equal((await withdraw(withdrawalRequest())).status, 409);
  assert.deepEqual(actions, ["delete-auth"]);

  await db.exec("UPDATE moviemo.pending_account_cleanups SET requested_at = now() - interval '6 minutes'");
  state.retainAuth = false;
  state.retainAvatar = true;
  const partial = await withdraw(withdrawalRequest());
  assert.equal(partial.status, 202);
  assert.deepEqual(await partial.json(), { status: "cleanup_pending" });
  assert.deepEqual(await owners(), [{ user_id: otherUserId }]);
  const pending = await listPendingCleanups(pool);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].user_id, userId);
  assert.equal(pending[0].has_active_auth, false);
  state.retainAvatar = false;
  await deleteAccountData(pool, userId);
  assert.equal(await deleteAccountAvatars(userId, pool), 1);
  assert.equal(state.avatarRemoved, true);
  await finishAccountCleanup(pool, userId);
  assert.deepEqual(await listPendingCleanups(pool), []);
  assert.deepEqual(await owners(), [{ user_id: otherUserId }]);
});

test("게스트 삭제는 같은 익명 세션에서만 가능하고 회원 탈퇴로 바뀌지 않는다", async t => {
  const { db, state, withdraw } = await setupWithdrawal(t);
  function guestRequest(appleFields: { appleBundleId?: string; appleAuthorizationCode?: string } = {}) {
    const req = withdrawalRequest({ ...confirmation, confirmation: "게스트 삭제", ...appleFields });
    req.headers.set("X-Account-Type", "guest");
    return req;
  }
  assert.equal((await withdraw(guestRequest())).status, 409);
  state.guest = true;
  assert.equal((await withdraw(guestRequest({ appleBundleId: "com.myuceller.moviemo" }))).status, 400);
  assert.equal((await withdraw(guestRequest({ appleAuthorizationCode }))).status, 400);
  assert.equal(state.authDeleted, false);
  assert.equal((await withdraw(withdrawalRequest())).status, 401);
  assert.equal((await withdraw(guestRequest())).status, 409);
  await db.query("UPDATE auth.users SET is_anonymous = true WHERE id = $1", [userId]);
  await db.query("UPDATE auth.sessions SET user_id = $1", [otherUserId]);
  assert.equal((await withdraw(guestRequest())).status, 409);
  assert.equal(state.authDeleted, false);
  await db.query("UPDATE auth.sessions SET user_id = $1, created_at = now() - interval '1 day'", [userId]);
  assert.equal((await withdraw(guestRequest())).status, 204);
  assert.equal(state.authDeleted, true);
});
