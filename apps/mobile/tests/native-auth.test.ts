import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { resendEmailChallenge, verifyEmailCode } from "../src/auth/email";
import { createAccount } from "../src/auth/account";
import { loadPublicConfig } from "../src/auth/config";
import { openSocialLogin, type LoginRequest } from "../src/social-login";

const origin = "https://app.example";
const config = { url: "https://movie.supabase.co", key: "sb_publishable_fixture" };
const state = "0123456789abcdef0123456789abcdef";
const code = "ef05b22f-38cd-454c-9aa8-85079c010129";

function accountResponse(id: string, isAnonymous: boolean) {
  const payload = Buffer.from(JSON.stringify({
    sub: id, exp: Math.floor(Date.now() / 1000) + 3600, is_anonymous: isAnonymous,
  })).toString("base64url");
  return {
    access_token: "e30." + payload + ".e30", refresh_token: "fixture-" + id, token_type: "bearer", expires_in: 3600,
    user: { id, is_anonymous: isAnonymous, user_metadata: {}, app_metadata: {} },
  };
}

function fixture({ guestEnabled = true, sameId = false } = {}) {
  const storage = new Map<string, string>();
  const guest = accountResponse("guest", true);
  const member = accountResponse(sameId ? "guest" : "member", false);
  const merges: Headers[] = [];
  const verifications: { email: string; token: string; type: string }[] = [];
  const resends: Request[] = [];
  const challenges: URL[] = [];
  const exchanges: { code_verifier: string; auth_code: string }[] = [];
  let signups = 0;
  let interruptMerge = false;

  const request: typeof fetch = async (input, init) => {
    const incoming = new Request(input, init);
    const url = new URL(incoming.url);
    if (incoming.url === origin + "/api/archive/merge") {
      merges.push(incoming.headers);
      if (interruptMerge) return Response.json({}, { status: 503 });
      return Response.json({ merged: true });
    }
    assert.equal(url.origin, config.url);
    switch (url.pathname) {
      case "/auth/v1/signup":
        signups++;
        if (guestEnabled) return Response.json(guest);
        return Response.json({ error_code: "anonymous_provider_disabled" }, { status: 422 });
      case "/auth/v1/user/identities/authorize": {
        challenges.push(url);
        assert.equal(incoming.headers.get("authorization"), "Bearer " + guest.access_token);
        const query = new URLSearchParams({
          response_type: "code", redirect_uri: config.url + "/auth/v1/callback", state: "supabase", client_id: "test",
        });
        return Response.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?" + query });
      }
      case "/auth/v1/resend":
        resends.push(incoming);
        return Response.json({});
      case "/auth/v1/verify":
        verifications.push(await incoming.json());
        return Response.json(member);
      case "/auth/v1/token":
        exchanges.push(await incoming.json());
        return Response.json(member);
      case "/auth/v1/user":
        return Response.json(incoming.headers.get("authorization") === "Bearer " + guest.access_token ? guest.user : member.user);
      case "/auth/v1/logout":
        return new Response(null, { status: 204 });
      default:
        assert.fail("예상하지 않은 경로 " + url.pathname);
    }
  };

  function start() {
    return createAccount(origin, config, {
      async requireAvailable() {},
      getItem: key => storage.get(key) ?? null,
      setItem(key, value) { storage.set(key, value); },
      removeItem(key) { storage.delete(key); },
    }, request);
  }

  function consent(login: LoginRequest) {
    if (!login.linkProvider) challenges.push(new URL(login.url));
    return openSocialLogin(login, origin, async (_, callback) => ({
      type: "success", url: callback + "?state=" + state + "&code=" + code,
    }), config.url);
  }

  return {
    start, consent, merges, challenges, exchanges, verifications, resends, guest, member,
    get signups() { return signups; },
    setInterrupted(value: boolean) { interruptMerge = value; },
  };
}

for (const provider of ["google", "kakao", "apple"] as const) {
  test(provider + " 인증 취소 후 재시도하면 PKCE로 교환하고 재실행과 로그아웃에 반영한다", async () => {
    const scenario = fixture({ guestEnabled: false });
    const account = scenario.start();
    assert.equal(await account.guests.open(), null);
    await assert.rejects(account.signInWithProvider(provider, state, async () => ({ status: "cancel", state })), { code: "cancel" });
    assert.equal(scenario.exchanges.length, 0);
    const member = await account.signInWithProvider(provider, state, scenario.consent);
    const query = scenario.challenges[0].searchParams;
    assert.equal(query.get("scope"), provider === "kakao" ? "profile_nickname,profile_image" : null);
    assert.equal(query.get("provider"), provider);
    assert.equal(query.get("redirect_to"), origin + "/auth/callback#app_state=" + state);
    assert.equal(scenario.exchanges[0].auth_code, code);
    const digest = createHash("sha256").update(scenario.exchanges[0].code_verifier).digest("base64url");
    assert.equal(query.get("code_challenge"), digest);
    assert.equal((await account.auth.getSession()).data.session, null);
    await account.acceptSession(member);
    const restarted = scenario.start();
    assert.equal((await restarted.guests.open())?.user.id, "member");
    assert.equal(scenario.signups, 1);
    assert.equal((await restarted.auth.signOut({ scope: "local" })).error, null);
    assert.equal(await scenario.start().guests.open(), null);
  });
}

test("기기 기록이 있을 때 익명 가입이 열려도 빈 보관함을 만들지 않고 기존 계정은 복원한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  assert.equal(await account.guests.open({ createAnonymous: false }), null);
  const member = await account.signInWithProvider("google", state, scenario.consent);
  await account.acceptSession(member);
  const restored = await scenario.start().guests.open({ createAnonymous: false });
  assert.equal(restored?.user.id, "member");
  assert.equal(scenario.signups, 0);
});

test("카카오 계정은 승인하기 전까지 기기의 게스트로 남고, 승인 후 통신 오류는 재실행하면 복구한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  assert.equal((await account.guests.open())?.user.id, "guest");
  const member = await account.signInWithProvider("kakao", state, scenario.consent);
  assert.equal((await scenario.start().guests.open())?.user.id, "guest");
  assert.equal(scenario.merges.length, 0);
  scenario.setInterrupted(true);
  await assert.rejects(account.acceptSession(member, "guest"), { code: "merge_pending" });
  assert.equal(scenario.merges[0].get("authorization"), "Bearer " + scenario.member.access_token);
  assert.equal(scenario.merges[0].get("x-anonymous-authorization"), "Bearer " + scenario.guest.access_token);
  scenario.setInterrupted(false);
  assert.equal((await scenario.start().guests.open())?.user.id, "member");
  assert.equal(scenario.merges.length, 2);
  for (const header of ["authorization", "x-anonymous-authorization"]) {
    assert.equal(scenario.merges[1].get(header), scenario.merges[0].get(header));
  }
  assert.equal(scenario.signups, 1);
});

test("처음 쓰는 Google 연동은 게스트의 ID를 유지하며 별도 기록 이전을 요청하지 않는다", async () => {
  const scenario = fixture({ sameId: true });
  const account = scenario.start();
  await account.guests.open();
  const linked = await account.signInWithProvider("google", state, scenario.consent, "guest");
  assert.equal(linked.user.id, "guest");
  assert.equal(linked.user.is_anonymous, false);
  assert.equal((await scenario.start().guests.open())?.user.is_anonymous, false);
  assert.equal(scenario.challenges[0].searchParams.get("code_challenge_method"), "s256");
  assert.equal(scenario.merges.length, 0);
});

test("HTTP 사설 주소와 비공개 키로 인증을 시작하지 않는다", async t => {
  t.mock.method(globalThis, "fetch", async () => assert.fail("외부 서버에 연결하면 안 된다"));
  const previousUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  try {
    await assert.rejects(loadPublicConfig("http://192.168.0.1", true), { code: "insecure_origin" });
    const request = async () => Response.json(config);
    assert.deepEqual(await loadPublicConfig("http://localhost:3000", true, request), config);
    await assert.rejects(loadPublicConfig("http://localhost:3000", false, request), { code: "insecure_origin" });
    await assert.rejects(loadPublicConfig(origin, false, async () => Response.json({ ...config, key: "sb_secret_forbidden" })));
    process.env.EXPO_PUBLIC_SUPABASE_URL = "https://other.supabase.co";
    await assert.rejects(loadPublicConfig(origin, false, request));
  } finally {
    if (previousUrl !== undefined) process.env.EXPO_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey !== undefined) process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = previousKey;
  }
});

test("이메일 가입은 숫자 여섯 자리만 email 인증으로 보내고 비밀번호 복구와 구분한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  const email = "owner@example.com";
  const challenge = { email, client: account.createCandidate(), state, purpose: "signup" as const };
  for (const invalid of ["12345", "1234567", "12345a"]) {
    await assert.rejects(verifyEmailCode(challenge, invalid), { code: "invalid_signup_code" });
  }
  assert.deepEqual(scenario.verifications, []);
  const member = await verifyEmailCode(challenge, "１２３- 456");
  assert.equal(member.user.id, "member");
  await verifyEmailCode({ ...challenge, purpose: "recovery" }, "12345678");
  assert.deepEqual(scenario.verifications.map(({ email, token, type }) => ({ email, token, type })), [
    { email, token: "123456", type: "email" },
    { email, token: "12345678", type: "recovery" },
  ]);
  assert.equal((await account.auth.getSession()).data.session, null);
});

test("인증번호를 다시 받을 때 대기 시간과 주소를 지키고 새 콜백에만 기존 동의 선택을 유지한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  const email = "signup@example.com";
  const agreements = { ageConfirmed: true, termsAccepted: true, privacyAcknowledged: true };
  const challenge = { email, client: account.createCandidate(), state, purpose: "signup" as const, agreements };
  const nextState = "abcdef0123456789abcdef0123456789";
  const waiting = await resendEmailChallenge(challenge, origin, nextState, Date.now() + 60_000);
  assert.equal(waiting, undefined);
  assert.equal(scenario.resends.length, 0);
  const resent = await resendEmailChallenge(challenge, origin, nextState, Date.now() - 1);
  assert.equal(resent?.state, nextState);
  assert.deepEqual(resent?.agreements, agreements);
  assert.equal(scenario.resends.length, 1);
  const request = scenario.resends[0];
  assert.equal(new URL(request.url).searchParams.get("redirect_to"), origin + "/auth/callback#app_state=" + nextState);
  const body = await request.json();
  assert.equal(body.type, "signup");
  assert.equal(body.email, email);
  assert.equal("agreements" in body, false);
});
