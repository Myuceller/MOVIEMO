import assert from "node:assert/strict";
import { test } from "node:test";
import { AuthApiError, type Session, type User } from "@supabase/supabase-js";
import { createGuestSessionManager } from "@moviemo/api-client/guest-session";

function makeSession(id: string, anonymous: boolean): Session {
  const user: User = {
    id, is_anonymous: anonymous, app_metadata: {}, user_metadata: {},
    aud: "authenticated", created_at: "2026-01-01T00:00:00Z",
  };
  return {
    user, token_type: "bearer", expires_in: 3600,
    access_token: "access-" + id, refresh_token: "refresh-" + id,
  };
}

const guest = makeSession("guest", true);
const upgraded = makeSession("guest", false);
const member = makeSession("member", false);
const otherMember = makeSession("other", false);

function createFixture(initialSession: Session | null = guest) {
  const stored = new Map<string, string>();
  const requests: Headers[] = [];
  let signupCount = 0;
  let switchCount = 0;
  let current = initialSession;
  const options: Parameters<typeof createGuestSessionManager>[0] = {
    storageKey: "test-account",
    storage: {
      getItem: key => stored.get(key) ?? null,
      setItem(key, value) { stored.set(key, value); },
      removeItem(key) { stored.delete(key); },
    },
    async requireStorage() {},
    auth: {
      async getSession() {
        return current ? { data: { session: current }, error: null } : { data: { session: null }, error: null };
      },
      async signInAnonymously() {
        signupCount++;
        current = guest;
        return { data: { session: guest, user: guest.user }, error: null };
      },
      async setSession(tokens) {
        switchCount++;
        current = tokens.access_token === upgraded.access_token ? upgraded : member;
        return { data: { session: current, user: current.user }, error: null };
      },
    },
    async restoreTarget(tokens) {
      assert.equal(tokens.refresh_token, member.refresh_token);
      return member;
    },
    async request(input, init) {
      assert.equal(input, "/api/archive/merge");
      assert.equal(init?.method, "POST");
      assert.equal(init?.redirect, "error");
      assert.equal(init?.body, undefined);
      requests.push(new Headers(init?.headers));
      return Response.json({ merged: true });
    },
  };
  return {
    options, stored, requests,
    start: () => createGuestSessionManager(options),
    changeSession(session: Session | null) { current = session; },
    get session() { return current; },
    get signups() { return signupCount; },
    get switches() { return switchCount; },
  };
}

test("동시 진입과 재실행에서 게스트를 한 번만 만들고 기존 회원은 유지한다", async () => {
  const fixture = createFixture(null);
  const manager = fixture.start();
  const sessions = await Promise.all([manager.open(), manager.open(), manager.open()]);
  assert.deepEqual(sessions, [guest, guest, guest]);
  assert.equal(await fixture.start().open(), guest);
  fixture.changeSession(member);
  assert.equal(await fixture.start().open(), member);
  assert.equal(fixture.signups, 1);
});

test("익명 가입을 꺼둔 동안에만 둘러보기로 돌아가고 기존 회원 세션은 유지한다", async () => {
  const fixture = createFixture(null);
  let attempts = 0;
  fixture.options.auth.signInAnonymously = async () => {
    attempts++;
    return {
      data: { user: null, session: null },
      error: new AuthApiError("Disabled", 422, "anonymous_provider_disabled"),
    };
  };
  const manager = fixture.start();
  assert.equal(await manager.open(), null);
  fixture.changeSession(member);
  assert.equal(await manager.open(), member);
  assert.equal(attempts, 1);
  assert.equal(fixture.switches, 0);
  assert.equal(fixture.requests.length, 0);
});

test("일시적인 인증 장애를 익명 가입 비활성화로 간주하지 않는다", async () => {
  const fixture = createFixture(null);
  fixture.options.auth.signInAnonymously = async () => ({
    data: { user: null, session: null },
    error: new AuthApiError("Too many requests", 429, "over_request_rate_limit"),
  });
  await assert.rejects(fixture.start().open(), { code: "over_request_rate_limit" });
});

test("기기의 세션을 읽지 못하면 새 익명 계정을 만들거나 기존 기록을 합치지 않는다", async () => {
  const fixture = createFixture(null);
  fixture.options.requireStorage = async () => { throw new Error("device locked"); };
  const manager = fixture.start();
  await assert.rejects(manager.open(), /device locked/);
  fixture.changeSession(guest);
  await assert.rejects(manager.merge(guest.user.id, member), /device locked/);
  assert.equal(fixture.session, guest);
  assert.equal(fixture.signups, 0);
  assert.equal(fixture.requests.length, 0);
});

test("신규 연동은 같은 사용자만 승격하고 뒤늦게 도착한 다른 계정의 콜백을 무시한다", async () => {
  const fixture = createFixture();
  const manager = fixture.start();
  for (const invalid of [member, guest]) {
    await assert.rejects(manager.acceptLinkedSession("guest", invalid), { code: "account_changed" });
  }
  assert.equal(fixture.switches, 0);
  assert.equal(await manager.acceptLinkedSession("guest", upgraded), upgraded);
  fixture.changeSession(otherMember);
  await assert.rejects(manager.acceptLinkedSession("guest", upgraded), { code: "account_changed" });
  assert.equal(fixture.session, otherMember);
  assert.equal(fixture.requests.length, 0);
});

test("양쪽 세션을 검증하는 API가 성공할 때까지 게스트 세션을 유지한다", async () => {
  const fixture = createFixture();
  const manager = fixture.start();
  for (const invalid of [guest, upgraded, makeSession("another-guest", true)]) {
    await assert.rejects(manager.merge("guest", invalid), { code: "account_changed" });
  }
  await assert.rejects(manager.merge("other-guest", member), { code: "account_changed" });
  assert.equal(fixture.requests.length, 0);
  assert.equal(await manager.merge("guest", member), member);
  assert.equal(fixture.requests[0].get("Authorization"), "Bearer " + member.access_token);
  assert.equal(fixture.requests[0].get("X-Anonymous-Authorization"), "Bearer " + guest.access_token);
  assert.equal(fixture.requests[0].get("X-Merge-Scope"), "account");
  assert.equal(fixture.stored.size, 0);
  assert.equal(fixture.switches, 1);
});

test("이전 버전의 기록 이전 동의만으로 친구와 그룹을 합치지 않는다", async () => {
  const fixture = createFixture();
  fixture.stored.set("test-account-pending-account", JSON.stringify({
    sourceId: guest.user.id, targetId: member.user.id,
    tokens: { access_token: member.access_token, refresh_token: member.refresh_token },
  }));
  await assert.rejects(fixture.start().open(), { code: "legacy_guest_session" });
  assert.equal(fixture.session, guest);
  assert.equal(fixture.requests.length, 0);
  assert.equal(fixture.stored.size, 1);
});

test("서버에서 이전을 거절하면 복구 대기값을 지우고 기존 게스트를 유지한다", async () => {
  const fixture = createFixture();
  fixture.options.request = async () => Response.json({ error: { code: "ARCHIVE_ALREADY_MERGED" } }, { status: 409 });
  await assert.rejects(fixture.start().merge("guest", member), { code: "merge_conflict" });
  assert.equal(fixture.stored.size, 0);
  assert.equal(await fixture.start().open(), guest);
  assert.equal(fixture.switches, 0);
});

test("서버의 응답을 받지 못해도 처음 확인한 계정끼리만 다시 요청하고 로그인한다", async () => {
  const fixture = createFixture();
  const successfulRequest = fixture.options.request;
  fixture.options.request = async () => { throw new Error("disconnected"); };
  const manager = fixture.start();
  await assert.rejects(manager.merge("guest", member), { code: "merge_pending" });
  assert.equal(fixture.session, guest);
  assert.equal(fixture.stored.size, 1);
  await assert.rejects(manager.requireLinkableGuest("guest"), { code: "merge_pending" });
  await assert.rejects(manager.merge("guest", otherMember), { code: "merge_conflict" });
  fixture.options.request = successfulRequest;
  assert.equal(await fixture.start().open(), member);
  assert.equal(await fixture.start().open(), member);
  assert.equal(fixture.requests.length, 1);
  assert.equal(fixture.stored.size, 0);
  assert.equal(fixture.switches, 1);
});

test("병합 중 대상 계정의 인증이 만료되면 같은 회원으로만 다시 인증해 마친다", async () => {
  const fixture = createFixture();
  const successfulRequest = fixture.options.request;
  fixture.options.request = async () => { throw new Error("disconnected"); };
  await assert.rejects(fixture.start().merge("guest", member), { code: "merge_pending" });
  fixture.options.request = successfulRequest;
  fixture.options.restoreTarget = async () => {
    throw new AuthApiError("expired", 400, "refresh_token_not_found");
  };
  const restarted = fixture.start();
  assert.equal(await restarted.open(), guest);
  assert.equal(restarted.mergeLoginRequired, true);
  await assert.rejects(restarted.merge("guest", otherMember), { code: "merge_conflict" });
  await assert.rejects(restarted.acceptLinkedSession("guest", upgraded), { code: "merge_pending" });
  assert.equal(fixture.requests.length, 0);
  assert.equal(await restarted.merge("guest", member), member);
  assert.equal(restarted.mergeLoginRequired, false);
  assert.equal(fixture.stored.size, 0);
});

test("응답 대기 중 계정이 바뀌면 다른 사용자의 세션 위에 이전 결과를 덮어쓰지 않는다", async () => {
  const fixture = createFixture();
  fixture.options.request = async () => {
    fixture.changeSession(otherMember);
    return Response.json({ merged: true });
  };
  await assert.rejects(fixture.start().merge("guest", member), { code: "merge_pending" });
  assert.equal(await fixture.start().open(), otherMember);
  assert.equal(fixture.switches, 0);
  assert.equal(fixture.stored.size, 0);
});

test("서버 병합 뒤 기기 초안 복사에 실패하면 같은 대상에 복구한 뒤에만 전환한다", async () => {
  const fixture = createFixture();
  const copies: string[][] = [];
  fixture.options.onMergeAccepted = async (sourceId, targetId) => {
    copies.push([sourceId, targetId]);
    if (copies.length === 1) throw new Error("storage locked");
  };
  await assert.rejects(fixture.start().merge("guest", member), { code: "merge_pending" });
  assert.equal(fixture.session, guest);
  assert.equal(fixture.switches, 0);
  await assert.rejects(fixture.start().merge("guest", otherMember), { code: "merge_conflict" });
  assert.equal(await fixture.start().open(), member);
  assert.deepEqual(copies, [["guest", "member"], ["guest", "member"]]);
  assert.equal(fixture.switches, 1);
  assert.equal(fixture.stored.size, 0);
});

test("같은 ID로 가입할 때도 초안을 먼저 인계한다", async () => {
  const fixture = createFixture();
  const copies: string[][] = [];
  fixture.options.onMergeAccepted = async (sourceId, targetId) => {
    assert.equal(fixture.switches, 0);
    copies.push([sourceId, targetId]);
  };
  assert.equal(await fixture.start().acceptLinkedSession("guest", upgraded), upgraded);
  assert.deepEqual(copies, [["guest", "guest"]]);
  assert.equal(fixture.requests.length, 0);
});
