import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { getEventListeners } from "node:events";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { completeAuthReturn } from "../src/lib/supabase/complete-auth-return";
import { createSocialLoginRequest, guestIdForIdentityLink, signInWithMobileBrowser, type SocialProvider } from "../src/lib/supabase/social-login";

const origin = "https://scenelog.example";
const code = "ef05b22f-38cd-454c-9aa8-85079c010129";
const state = "0123456789abcdef0123456789abcdef";
const appCallback = "com.myuceller.scenelog://auth/callback";
const eventName = "scenelog-auth-result";

async function completeBrowserCallback(url: URL) {
  let didExchangeCode = false;
  const response = await completeAuthReturn(url, false, async () => {
    didExchangeCode = true;
    throw new Error("No PKCE verifier in the external browser");
  });
  assert.equal(didExchangeCode, false);
  return response;
}

function startLogin(provider: SocialProvider) {
  const exchanges: { auth_code: string; code_verifier: string }[] = [];
  const { auth } = createClient("https://auth-test.invalid", "test-key", {
    auth: { flowType: "pkce", persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        assert.equal(request.url, "https://auth-test.invalid/auth/v1/token?grant_type=pkce");
        exchanges.push(await request.json());
        return Response.json({
          access_token: "fixture-access-token",
          refresh_token: "fixture-refresh-token",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: "fixture-user" },
        });
      },
    },
  });

  const controller = new AbortController();
  const eventTarget = new EventTarget();
  const posted = Promise.withResolvers<string>();
  const result = signInWithMobileBrowser({
    auth,
    provider,
    origin,
    bridge: { postMessage: posted.resolve },
    eventTarget,
    signal: controller.signal,
  });
  function reply(detail: unknown) {
    eventTarget.dispatchEvent(new CustomEvent(eventName, { detail }));
  }
  return { auth, controller, eventTarget, exchanges, posted: posted.promise, reply, result };
}

for (const provider of ["google", "kakao"] as const) {
  test(`${provider} 로그인 코드를 같은 WebView에서만 한 번 교환해 세션을 만든다`, async () => {
    const login = startLogin(provider);
    const message = await login.posted;
    const request = JSON.parse(message);
    assert.deepEqual(Object.keys(request).sort(), ["state", "type", "url"]);
    assert.equal(request.type, "social-login");
    assert.match(request.state, /^[a-f0-9]{32}$/);
    const authorize = new URL(request.url);
    assert.equal(authorize.searchParams.get("provider"), provider);
    assert.equal(authorize.searchParams.get("scope"), provider === "kakao" ? "profile_nickname,profile_image" : null);
    assert.equal(authorize.searchParams.get("code_challenge_method"), "s256");
    const redirectTo = authorize.searchParams.get("redirect_to");
    assert.equal(redirectTo, `${origin}/auth/callback#app_state=${request.state}`);
    const callback = new URL(redirectTo);
    callback.searchParams.set("code", code);
    const response = await completeBrowserCallback(callback);
    assert.deepEqual(response, { status: "return-to-app", href: `${appCallback}?state=${request.state}&code=${code}` });

    // 다른 화면에서 웹 로그인을 시작해도 처음 발급한 검증 키와 짝이 맞아야 한다.
    const webCallback = `${origin}/auth/callback#next=%2Fsettings`;
    const browserLogin = await createSocialLoginRequest(login.auth, provider, webCallback);
    assert.equal(new URL(browserLogin.url).searchParams.get("redirect_to"), webCallback);

    login.reply({ status: "success", state: "unrelated", code });
    assert.equal(getEventListeners(login.eventTarget, eventName).length, 1);
    login.reply({ status: "success", state: request.state, code });
    login.reply({ status: "success", state: request.state, code });
    assert.equal(await login.result, "success");
    assert.equal(getEventListeners(login.eventTarget, eventName).length, 0);
    assert.equal(login.exchanges.length, 1);
    const exchange = login.exchanges[0];
    assert.equal(exchange.auth_code, code);
    assert.equal(message.includes(exchange.code_verifier), false);
    const challenge = createHash("sha256").update(exchange.code_verifier).digest("base64url");
    assert.equal(challenge, authorize.searchParams.get("code_challenge"));
    assert.equal((await login.auth.getSession()).data.session?.user.id, "fixture-user");
  });
}

test("검증 키를 평문으로 담은 로그인 링크를 앱에 전송하지 않는다", async () => {
  const messages: string[] = [];
  const result = await signInWithMobileBrowser({
    auth: {
      signInWithOAuth: async ({ provider }) => ({
        data: { provider, url: "https://auth-test.invalid/auth/v1/authorize?code_challenge_method=plain&code_challenge=secret" },
        error: null,
      }),
      exchangeCodeForSession: async () => assert.fail("인증 코드를 교환하면 안 된다."),
      linkIdentity: async () => assert.fail("게스트 연동 경로에 접근하면 안 된다."),
    },
    provider: "google",
    origin,
    bridge: { postMessage: (message) => messages.push(message) },
    eventTarget: new EventTarget(),
    signal: new AbortController().signal,
  });
  assert.equal(result, "insecure");
  assert.deepEqual(messages, []);
});

test("취소, 오류, Expo Go, 잘못된 코드에는 로그인하지 않고 다음 시도를 준비한다", async () => {
  const states = new Set<string>();
  for (const status of ["cancel", "error", "unsupported", "timeout", "success"]) {
    const login = startLogin("google");
    const request = JSON.parse(await login.posted);
    assert.equal(states.has(request.state), false);
    states.add(request.state);
    login.reply({ status, state: request.state, code: "invalid.jwt.token" });
    assert.equal(await login.result, status === "success" ? "error" : status);
    assert.equal(getEventListeners(login.eventTarget, eventName).length, 0);
    assert.equal(login.exchanges.length, 0);
  }
});

test("웹 타이머가 멈춘 동안 만료된 로그인 코드를 교환하지 않는다", async (context) => {
  context.mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.now() });
  const login = startLogin("google");
  const request = JSON.parse(await login.posted);
  context.mock.timers.setTime(Date.now() + 300_000);
  login.reply({ status: "success", state: request.state, code });
  assert.equal(await login.result, "timeout");
  assert.equal(login.exchanges.length, 0);
});

test("화면을 닫거나 대기 시간이 지나면 뒤늦은 인증 응답을 무시한다", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  for (const status of ["cancel", "timeout"]) {
    const login = startLogin("kakao");
    const request = JSON.parse(await login.posted);
    if (status === "cancel") login.controller.abort();
    else context.mock.timers.tick(5 * 60_000);
    login.reply({ status: "success", state: request.state, code });
    assert.equal(await login.result, status);
    assert.equal(getEventListeners(login.eventTarget, eventName).length, 0);
    assert.equal(login.exchanges.length, 0);
  }
});

test("앱 콜백에 토큰이나 오류 정보가 섞여도 고정된 주소에 오류 여부만 보낸다", async () => {
  for (const query of [
    "",
    "error=access_denied&error_description=private",
    `code=${code}&code=${code}`,
    `code=${code}&access_token=private&refresh_token=private`,
    `code=${code}&next=https://other.example`,
    "code=invalid.jwt.token",
  ]) {
    const callback = new URL(`/auth/callback?${query}#app_state=${state}`, origin);
    const response = await completeBrowserCallback(callback);
    assert.deepEqual(response, { status: "return-to-app", href: `${appCallback}?state=${state}&error=1` });
  }
});

test("잘못된 앱 상태값은 앱으로 보내거나 외부 브라우저에서 교환하지 않는다", async () => {
  for (const fragment of [
    "app_state=",
    "app_state=xyz",
    `app_state=${state}&app_state=${state}`,
    `app_state=${state}&next=/login`,
  ]) {
    const callback = new URL(`/auth/callback?code=${code}#${fragment}`, origin);
    const response = await completeBrowserCallback(callback);
    assert.equal(response.status, "failed");
  }
});

test("카카오 게스트 연동은 이메일이나 게스트 토큰을 요구하지 않고 별도 로그인으로 시작한다", async () => {
  const { auth } = createClient("https://auth-test.invalid", "test-key", {
    auth: { flowType: "pkce", persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async () => assert.fail("카카오 계정을 게스트에 직접 연결하면 안 된다."),
    },
  });
  const linkUserId = guestIdForIdentityLink("kakao", "guest-id");
  assert.equal(linkUserId, undefined);
  const request = await createSocialLoginRequest(auth, "kakao", origin + "/auth/callback", linkUserId);
  const url = new URL(request.url);
  assert.equal(url.pathname, "/auth/v1/authorize");
  assert.equal(url.searchParams.get("provider"), "kakao");
  assert.equal(url.searchParams.get("scope"), "profile_nickname,profile_image");
  assert.equal(url.searchParams.get("code_challenge_method"), "s256");
  assert.equal(url.href.includes("guest-id"), false);
});

test("Google 신규 연결은 익명 계정으로 요청하고 PKCE 교환 후 같은 사용자 ID를 유지한다", async () => {
  const provider = "google";
  const eventTarget = new EventTarget();
  let authorization: URL | undefined;
  let verifier = "";
  const consentUrl = "https://accounts.google.com/o/oauth2/v2/auth";

  function session(anonymous: boolean) {
    return Response.json({
      access_token: anonymous ? "anonymous-access" : "linked-access",
      refresh_token: "private-refresh", expires_in: 3600, token_type: "bearer",
      user: { id: "same-user", is_anonymous: anonymous },
    });
  }

  const { auth } = createClient("https://auth-test.invalid", "test-key", {
    auth: { flowType: "pkce", persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname === "/auth/v1/signup") return session(true);
        if (url.pathname === "/auth/v1/user/identities/authorize") {
          authorization = url;
          assert.equal(request.method, "GET");
          assert.equal(request.headers.get("authorization"), "Bearer anonymous-access");
          return Response.json({ url: consentUrl });
        }
        assert.equal(url.pathname, "/auth/v1/token");
        const body = await request.json();
        assert.equal(body.auth_code, code);
        verifier = body.code_verifier;
        return session(false);
      },
    },
  });
  assert.equal((await auth.signInAnonymously()).data.user?.is_anonymous, true);
  let message = "";
  const status = await signInWithMobileBrowser({
    auth, provider, origin, eventTarget, signal: new AbortController().signal, linkUserId: guestIdForIdentityLink(provider, "same-user"),
    bridge: {
      postMessage(payload) {
        message = payload;
        const detail = { state: JSON.parse(payload).state, status: "success", code };
        eventTarget.dispatchEvent(new CustomEvent(eventName, { detail }));
      },
    },
  });
  assert.equal(status, "success");
  assert.ok(authorization);
  const request = JSON.parse(message);
  assert.deepEqual(request, { state: request.state, type: "social-login", url: consentUrl, linkProvider: provider });
  assert.equal(authorization.searchParams.get("provider"), provider);
  assert.equal(authorization.searchParams.get("scope"), null);
  assert.equal(authorization.searchParams.get("redirect_to"), `${origin}/auth/callback#app_state=${request.state}`);
  assert.equal(authorization.searchParams.get("code_challenge_method"), "s256");
  assert.equal(authorization.searchParams.get("code_challenge"), createHash("sha256").update(verifier).digest("base64url"));
  const linked = (await auth.getSession()).data.session;
  assert.equal(linked?.user.id, "same-user");
  assert.equal(linked?.user.is_anonymous, false);
});
