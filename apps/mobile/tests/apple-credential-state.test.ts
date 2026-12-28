import assert from "node:assert/strict";
import { test } from "node:test";
import type { Session, User } from "@supabase/supabase-js";
import { getAppleUserId, watchAppleCredential } from "../src/auth/apple-credential-state";

const states = { REVOKED: 0, AUTHORIZED: 1, NOT_FOUND: 2, TRANSFERRED: 3 } as const;
const apple = { id: "apple-user", user_id: "member", identity_id: "internal", provider: "apple" };
const google = { ...apple, id: "google-user", provider: "google" };
const user: User = {
  id: "member", aud: "authenticated", created_at: "2026-01-01",
  identities: [apple], app_metadata: { provider: "apple" }, user_metadata: {},
};
const session: Session = {
  user, access_token: "original", refresh_token: "refresh", expires_in: 3600, token_type: "bearer",
};

function fixture(getCredentialState: () => Promise<number>, current: Session | null = session) {
  const queries: string[] = [];
  const signOuts: unknown[] = [];
  const auth = {
    async getSession() {
      if (!current) return { data: { session: null }, error: null };
      return { data: { session: current }, error: null };
    },
    async signOut(options: unknown) {
      signOuts.push(options);
      return { error: null };
    },
  };
  const credentials = {
    AppleAuthenticationCredentialState: states,
    async getCredentialStateAsync(id: string) {
      queries.push(id);
      return getCredentialState();
    },
  };
  const watch = (member: User) => watchAppleCredential(auth, { ...session, user: member }, credentials);
  return { watch, queries, signOuts };
}

test("본인의 Apple 식별자만 반환하고 다른 로그인 수단도 연결된 계정은 자동 로그아웃하지 않는다", () => {
  const linked = { ...user, identities: [apple, google] };
  assert.equal(getAppleUserId(linked), apple.id);
  const { watch } = fixture(async () => states.REVOKED);
  assert.equal(watch(linked), undefined);
  assert.equal(watch({ ...user, app_metadata: { providers: ["apple", "google"] } }), undefined);
  for (const member of [
    { ...user, is_anonymous: true },
    { ...user, identities: undefined, user_metadata: { sub: apple.id } },
    { ...user, identities: [google] },
    { ...user, identities: [{ ...apple, user_id: "other" }] },
    { ...user, identities: [{ ...apple, id: "" }] },
    { ...user, identities: [apple, { ...apple, id: "second" }] },
  ]) {
    assert.equal(getAppleUserId(member), undefined);
    assert.equal(watch(member), undefined);
  }
});

test("Apple 연결이 해제되거나 사라졌을 때 해당 기기만 로그아웃한다", async () => {
  for (const state of [states.REVOKED, states.NOT_FOUND]) {
    const { watch, queries, signOuts } = fixture(async () => state);
    await watch(user)?.check();
    assert.deepEqual(queries, [apple.id]);
    assert.deepEqual(signOuts, [{ scope: "local" }]);
  }
});

test("정상, 이전 또는 조회 실패 상태에서는 현재 세션을 유지한다", async () => {
  const { watch, queries, signOuts } = fixture(async () => {
    if (queries.length === 1) throw new Error("offline");
    return queries.length === 2 ? states.AUTHORIZED : states.TRANSFERRED;
  });
  const watcher = watch(user);
  assert.ok(watcher);
  await watcher.check();
  await watcher.check();
  await watcher.check();
  assert.equal(queries.length, 3);
  assert.deepEqual(signOuts, []);
});

test("조회 중 계정 · 토큰 · 로그인 수단이 바뀌거나 감시가 중단되면 응답을 버린다", async () => {
  for (const current of [
    null,
    { ...session, user: { ...user, id: "other" } },
    { ...session, access_token: "renewed" },
    { ...session, user: { ...user, identities: [google] } },
  ]) {
    const { watch, signOuts } = fixture(async () => states.REVOKED, current);
    await watch(user)?.check();
    assert.deepEqual(signOuts, []);
  }
  const { watch, signOuts } = fixture(async () => states.REVOKED);
  const watcher = watch(user);
  assert.ok(watcher);
  const pending = watcher.check();
  watcher.stop();
  await pending;
  assert.deepEqual(signOuts, []);
});

test("앱 복귀와 해제 알림이 겹치면 최신 확인 결과만 적용한다", async () => {
  const { watch, queries, signOuts } = fixture(async () => {
    return queries.length === 1 ? states.NOT_FOUND : states.AUTHORIZED;
  });
  const watcher = watch(user);
  assert.ok(watcher);
  await Promise.all([watcher.check(), watcher.check()]);
  assert.equal(queries.length, 2);
  assert.deepEqual(signOuts, []);
});
