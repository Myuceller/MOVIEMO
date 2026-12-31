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
    access_token: "access-" + id + "-" + anonymous, refresh_token: "refresh-" + id + "-" + anonymous,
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
        const account = [guest, member, upgraded].find(session => session.access_token === tokens.access_token);
        assert.ok(account);
        current = account;
        return { data: { session: current, user: current.user }, error: null };
      },
    },
    async validateSession(tokens) {
      if (tokens.refresh_token === guest.refresh_token) return guest;
      assert.equal(tokens.refresh_token, member.refresh_token);
      return member;
    },
    async request(input, init) {
      assert.equal(input, "/api/archive/merge");
      assert.equal(init?.method, "GET");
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
  await assert.rejects(manager.signInSeparately(guest.user.id, member), /device locked/);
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

test("다른 회원 로그인은 서버 이전과 초안 복사 없이 회원만 열고 로그아웃하면 게스트를 복원한다", async () => {
  const fixture = createFixture();
  fixture.options.onDraftTransfer = async () => assert.fail("다른 ID에 초안을 넘기면 안 된다");
  const manager = fixture.start();
  for (const invalid of [guest, upgraded, makeSession("another-guest", true)]) {
    await assert.rejects(manager.signInSeparately("guest", invalid), { code: "account_changed" });
  }
  await assert.rejects(manager.signInSeparately("other-guest", member), { code: "account_changed" });
  assert.equal(await manager.signInSeparately("guest", member), member);
  assert.equal(await fixture.start().open(), member);
  assert.equal(fixture.stored.size, 1);
  assert.equal(fixture.stored.has("test-account-pending-account"), false);
  fixture.changeSession(null);
  assert.equal(await fixture.start().open(), guest);
  assert.equal(fixture.requests.length, 0);
  assert.equal(fixture.signups, 0);
  assert.equal(fixture.switches, 2);
  assert.equal(fixture.stored.size, 0);
});

test("게스트를 보관하지 못하면 로그인 전에 멈추고 원래 계정을 유지한다", async () => {
  const fixture = createFixture();
  fixture.options.storage.setItem = async () => { throw new Error("storage locked"); };
  await assert.rejects(fixture.start().signInSeparately("guest", member), /storage locked/);
  assert.equal(fixture.session, guest);
  assert.equal(fixture.switches, 0);
});

test("회원 로그인 실패 뒤 같은 ID로 가입하고 로그아웃하면 옛 게스트를 복원하지 않는다", async () => {
  const fixture = createFixture();
  const install = fixture.options.auth.setSession;
  fixture.options.auth.setSession = async () => { throw new Error("offline"); };
  const manager = fixture.start();
  await assert.rejects(manager.signInSeparately("guest", member), /offline/);
  assert.equal(fixture.session, guest);
  assert.equal(fixture.stored.size, 0);
  fixture.options.auth.setSession = install;
  await manager.acceptLinkedSession("guest", upgraded);
  fixture.changeSession(null);
  assert.equal(await fixture.start().open({ createAnonymous: false }), null);
});

test("회원 세션 저장 직후 오류가 와도 회원 로그아웃 시 원래 게스트로 돌아간다", async () => {
  const fixture = createFixture();
  const install = fixture.options.auth.setSession;
  fixture.options.auth.setSession = async tokens => {
    await install(tokens);
    throw new Error("interrupted");
  };
  await assert.rejects(fixture.start().signInSeparately("guest", member), /interrupted/);
  assert.equal(fixture.session, member);
  fixture.changeSession(null);
  fixture.options.auth.setSession = install;
  assert.equal(await fixture.start().open(), guest);
  assert.equal(fixture.signups, 0);
});

test("회원 전환 직전에 중단된 경우 남은 사본을 지우고 탈퇴한 게스트를 다시 열지 않는다", async () => {
  const fixture = createFixture();
  await fixture.start().signInSeparately("guest", member);
  fixture.changeSession(guest);
  assert.equal(await fixture.start().open(), guest);
  assert.equal(fixture.stored.size, 0);
  fixture.changeSession(null);
  assert.equal(await fixture.start().open({ createAnonymous: false }), null);
});

test("게스트 복원 중 통신 오류나 ID 변경은 다른 계정을 열거나 새 게스트를 생성하지 않는다", async () => {
  const fixture = createFixture();
  await fixture.start().signInSeparately("guest", member);
  fixture.changeSession(null);
  fixture.options.validateSession = async () => { throw new Error("offline"); };
  await assert.rejects(fixture.start().open(), /offline/);
  for (const invalid of [upgraded, member, makeSession("another-guest", true)]) {
    fixture.options.validateSession = async () => invalid;
    await assert.rejects(fixture.start().open(), { code: "guest_session_expired" });
  }
  fixture.options.validateSession = async () => {
    throw new AuthApiError("expired", 400, "refresh_token_not_found");
  };
  await assert.rejects(fixture.start().open(), { code: "guest_session_expired" });
  assert.equal(fixture.session, null);
  assert.equal(fixture.signups, 0);
  assert.equal(fixture.stored.size, 1);
  fixture.options.validateSession = async () => guest;
  assert.equal(await fixture.start().open(), guest);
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

function createLegacyFixture() {
  const fixture = createFixture();
  fixture.stored.set("test-account-pending-account", JSON.stringify({
    scope: "account", sourceId: guest.user.id, targetId: member.user.id,
    tokens: { access_token: member.access_token, refresh_token: member.refresh_token },
  }));
  return fixture;
}

test("구버전 요청이 실행되지 않았다면 대기값만 지우고 게스트로 남는다", async () => {
  const fixture = createLegacyFixture();
  fixture.options.request = async (_, init) => {
    assert.equal(init?.method, "GET");
    return Response.json({ error: { code: "ACCOUNT_MERGE_DISABLED" } }, { status: 410 });
  };
  assert.equal(await fixture.start().open(), guest);
  assert.equal(fixture.stored.size, 0);
  assert.equal(fixture.switches, 0);
});

test("구버전 이전은 완료된 경우에만 조회로 복구하고 응답 오류가 나면 대기값을 유지한다", async () => {
  const fixture = createLegacyFixture();
  const successfulRequest = fixture.options.request;
  for (const status of [401, 405, 410, 429, 503]) {
    fixture.options.request = async () => Response.json({}, { status });
    await assert.rejects(fixture.start().open(), { code: "merge_pending" });
    assert.equal(fixture.stored.size, 1);
    assert.equal(fixture.session, guest);
  }
  fixture.options.request = successfulRequest;
  assert.equal(await fixture.start().open(), member);
  assert.equal(fixture.requests.length, 1);
  assert.equal(fixture.requests[0].get("Authorization"), "Bearer " + member.access_token);
  assert.equal(fixture.requests[0].get("X-Anonymous-Authorization"), "Bearer " + guest.access_token);
  assert.equal(fixture.requests[0].get("X-Merge-Scope"), "account");
  assert.equal(fixture.stored.size, 0);
  assert.equal(fixture.switches, 1);
});

test("서버가 구버전 계정 불일치를 확정하면 인증 파일은 보관하고 복구 옵션을 제공한다", async () => {
  const fixture = createLegacyFixture();
  fixture.options.request = async () => Response.json({
    error: { code: "ARCHIVE_ALREADY_MERGED" },
  }, { status: 409 });
  await assert.rejects(fixture.start().open(), { code: "legacy_guest_session" });
  assert.equal(fixture.stored.size, 1);
  assert.equal(fixture.session, guest);
  assert.equal(fixture.switches, 0);
});

test("구버전 결과 확인에 필요한 인증이 만료되면 같은 회원으로만 다시 인증한다", async () => {
  const fixture = createLegacyFixture();
  fixture.options.validateSession = async () => {
    throw new AuthApiError("expired", 400, "refresh_token_not_found");
  };
  const restarted = fixture.start();
  assert.equal(await restarted.open(), guest);
  assert.equal(restarted.recoveryLoginRequired, true);
  await assert.rejects(restarted.signInSeparately("guest", otherMember), { code: "merge_conflict" });
  await assert.rejects(restarted.acceptLinkedSession("guest", upgraded), { code: "merge_pending" });
  assert.equal(fixture.requests.length, 0);
  assert.equal(await restarted.signInSeparately("guest", member), member);
  assert.equal(restarted.recoveryLoginRequired, false);
  assert.equal(fixture.stored.size, 0);
});

test("구버전 결과 조회 중 계정이 바뀌면 다른 계정의 세션을 덮어쓰지 않는다", async () => {
  const fixture = createLegacyFixture();
  fixture.options.request = async () => {
    fixture.changeSession(otherMember);
    return Response.json({ merged: true });
  };
  await assert.rejects(fixture.start().open(), { code: "merge_pending" });
  assert.equal(await fixture.start().open(), otherMember);
  assert.equal(fixture.switches, 0);
  assert.equal(fixture.stored.size, 0);
});

test("구버전에서 이미 이전된 계정의 기기 초안 복원이 실패하면 같은 계정으로만 재시도한다", async () => {
  const fixture = createLegacyFixture();
  const copies: string[][] = [];
  fixture.options.onDraftTransfer = async (sourceId, targetId) => {
    copies.push([sourceId, targetId]);
    if (copies.length === 1) throw new Error("storage locked");
  };
  await assert.rejects(fixture.start().open(), { code: "merge_pending" });
  assert.equal(fixture.session, guest);
  assert.equal(fixture.switches, 0);
  await assert.rejects(fixture.start().signInSeparately("guest", otherMember), { code: "merge_conflict" });
  assert.equal(await fixture.start().open(), member);
  assert.deepEqual(copies, [["guest", "member"], ["guest", "member"]]);
  assert.equal(fixture.switches, 1);
  assert.equal(fixture.stored.size, 0);
});

test("같은 ID로 가입할 때도 초안을 먼저 인계한다", async () => {
  const fixture = createFixture();
  const copies: string[][] = [];
  fixture.options.onDraftTransfer = async (sourceId, targetId) => {
    assert.equal(fixture.switches, 0);
    copies.push([sourceId, targetId]);
  };
  assert.equal(await fixture.start().acceptLinkedSession("guest", upgraded), upgraded);
  assert.deepEqual(copies, [["guest", "guest"]]);
  assert.equal(fixture.requests.length, 0);
});
