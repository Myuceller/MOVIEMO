import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { expo } from "../app.json";
import { loginResultScript, openSocialLogin, readLoginRequest, startLoginAttempt } from "../src/social-login";

const origin = "https://scenelog.example";
const project = "https://scenelog-test.supabase.co";
const state = "0123456789abcdef0123456789abcdef";
const code = "88b2ba79-5e32-4365-a484-be52a96a1b76";
const appCallback = `${expo.scheme}://auth/callback`;

function authorizationUrl(provider = "google") {
  const login = new URL("/auth/v1/authorize", project);
  login.searchParams.set("provider", provider);
  login.searchParams.set("redirect_to", `${origin}/auth/callback#app_state=${state}`);
  login.searchParams.set("code_challenge", "a".repeat(43));
  login.searchParams.set("code_challenge_method", "s256");
  if (provider === "kakao") login.searchParams.set("scope", "profile_nickname,profile_image");
  return login;
}

function startPendingLogin() {
  const browser = Promise.withResolvers<{ type: string; url?: string }>();
  const replies: unknown[] = [];
  let dismissals = 0;
  const attempt = startLoginAttempt({ state, url: authorizationUrl().href }, {
    origin,
    openBrowser: () => browser.promise,
    dismissBrowser: () => { dismissals++; },
    onResult: (result) => replies.push(result),
  });
  async function completeLogin() {
    browser.resolve({ type: "success", url: `${appCallback}?state=${state}&code=${code}` });
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  return { attempt, replies, completeLogin, dismissals: () => dismissals };
}

test("5분이 지나면 인증 창을 한 번 닫고 늦은 성공 응답을 무시한다", async (context) => {
  context.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const login = startPendingLogin();
  context.mock.timers.tick(299_999);
  login.attempt.checkExpiration();
  assert.equal(login.dismissals(), 0);
  context.mock.timers.tick(1);
  login.attempt.checkExpiration();
  await login.completeLogin();
  assert.equal(login.dismissals(), 1);
  assert.deepEqual(login.replies, [{ state, status: "timeout" }]);
});

test("화면을 떠난 요청의 타이머와 응답이 새 로그인에 영향을 주지 않는다", async (context) => {
  context.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const previous = startPendingLogin();
  previous.attempt.cancel();
  const retry = startPendingLogin();
  await previous.completeLogin();
  await retry.completeLogin();
  context.mock.timers.tick(300_000);
  assert.equal(previous.dismissals(), 1);
  assert.deepEqual(previous.replies, []);
  assert.equal(retry.dismissals(), 0);
  assert.deepEqual(retry.replies, [{ state, status: "success", code }]);
});

test("앱 복귀 시 타이머가 밀렸어도 만료된 인증 창과 응답을 처리한다", async (context) => {
  context.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const resumed = startPendingLogin();
  const late = startPendingLogin();
  context.mock.timers.setTime(301_000);
  resumed.attempt.checkExpiration();
  await late.completeLogin();
  assert.equal(resumed.dismissals(), 1);
  assert.deepEqual(resumed.replies, [{ state, status: "timeout" }]);
  assert.deepEqual(late.replies, [{ state, status: "timeout" }]);
});

function identityLinkUrl(provider: "google" | "kakao") {
  const consent = new URL(provider === "google"
    ? "https://accounts.google.com/o/oauth2/v2/auth"
    : "https://kauth.kakao.com/oauth/authorize");
  consent.searchParams.set("client_id", "test-client");
  consent.searchParams.set("redirect_uri", project + "/auth/v1/callback");
  consent.searchParams.set("response_type", "code");
  consent.searchParams.set("state", "supabase-provider-state");
  return consent;
}

for (const linkProvider of ["google", "kakao"] as const) {
  test(`${linkProvider} 계정 연결 동의 화면을 열고 앱 복귀 시 일회용 코드를 받는다`, async () => {
    const url = identityLinkUrl(linkProvider).href;
    const request = readLoginRequest(JSON.stringify({ type: "social-login", state, url, linkProvider }));
    assert.ok(request);
    assert.equal(request.linkProvider, linkProvider);
    const result = await openSocialLogin(request, origin, async (address, callback) => {
      assert.equal(address, url);
      assert.equal(callback, appCallback);
      return { type: "success", url: `${callback}?state=${state}&code=${code}` };
    }, project);
    assert.deepEqual(result, { state, code, status: "success" });
  });

  test(`${linkProvider} 연결 시 다른 프로젝트 복귀 주소, 중복 client_id, 제공자 불일치는 브라우저를 열기 전에 거절한다`, async () => {
    const wrongCallback = identityLinkUrl(linkProvider);
    wrongCallback.searchParams.set("redirect_uri", "https://other.supabase.co/auth/v1/callback");
    const duplicateClient = identityLinkUrl(linkProvider);
    duplicateClient.searchParams.append("client_id", "other-client");
    const wrongProvider = identityLinkUrl(linkProvider === "google" ? "kakao" : "google");
    let opened = false;
    for (const consent of [wrongCallback, duplicateClient, wrongProvider]) {
      const request = { state, url: consent.href, linkProvider };
      const result = await openSocialLogin(request, origin, async () => {
        opened = true;
        return { type: "dismiss" };
      }, project);
      assert.deepEqual(result, { state, status: "error" });
    }
    assert.equal(opened, false);
  });
}

for (const provider of ["google", "kakao"]) {
  test(`${provider} 인증 후 로그인 요청을 보낸 서버에만 일회용 코드를 전달한다`, async () => {
    const url = authorizationUrl(provider).href;
    const request = readLoginRequest(JSON.stringify({ type: "social-login", state, url }));
    assert.ok(request);
    const result = await openSocialLogin(request, origin, async (address, callback) => {
      assert.equal(address, url);
      assert.equal(callback, appCallback);
      return { type: "success", url: `${callback}?state=${state}&code=${code}` };
    }, project);
    assert.deepEqual(result, { state, code, status: "success" });

    const window = new EventTarget();
    const received: string[] = [];
    window.addEventListener("scenelog-auth-result", event => received.push((event as CustomEvent).detail.code));
    const script = loginResultScript(origin, result);
    runInNewContext(script, { window, CustomEvent, location: new URL("https://other.example") });
    assert.deepEqual(received, []);
    runInNewContext(script, { window, CustomEvent, location: new URL(origin) });
    assert.deepEqual(received, [code]);
  });
}

test("다른 메시지와 잘못된 상태값, 과도하게 긴 요청은 로그인으로 처리하지 않는다", () => {
  const url = authorizationUrl().href;
  assert.equal(readLoginRequest("social-login"), null);
  assert.equal(readLoginRequest(JSON.stringify({ type: "stage", state, url })), null);
  assert.equal(readLoginRequest(JSON.stringify({ type: "social-login", state, url, linkProvider: "other" })), null);
  assert.equal(readLoginRequest(JSON.stringify({ type: "social-login", state: "?", url })), null);
  assert.equal(readLoginRequest(JSON.stringify({ type: "social-login", state, url: url.repeat(80) })), null);
});

test("서버, 제공자, 복귀 주소나 PKCE가 다르면 시스템 브라우저를 열지 않는다", async () => {
  const valid = authorizationUrl().href;
  let opened = false;
  async function browser() {
    opened = true;
    return { type: "dismiss" };
  }
  for (const url of [
    valid.replace("https://", "http://"),
    valid.replace(project, project + ".example"),
    valid.replace(project, "https://login.example@" + new URL(project).hostname),
    valid.replace("authorize", "logout"),
    valid.replace("scenelog.example", "other.example"),
    valid.replace(state, state.toUpperCase()),
    valid.replace("s256", "plain"),
    valid.replace("a".repeat(43), ""),
    valid + "&provider=kakao",
    valid + "&redirect_to=https://other.example",
    authorizationUrl("other").href,
    authorizationUrl("kakao").href + "&scope=account_email",
  ]) {
    assert.deepEqual(await openSocialLogin({ state, url }, origin, browser), { state, status: "error" });
  }
  await openSocialLogin({ state, url: valid }, origin, browser, "https://other.supabase.co");
  assert.equal(opened, false);
});

test("다른 앱이나 요청의 응답, 중복된 코드, 토큰, 오류는 WebView에 전달하지 않는다", async () => {
  const request = { state, url: authorizationUrl().href };
  const success = `${appCallback}?state=${state}&code=${code}`;
  for (const url of [
    success.replace(appCallback, "other://auth/callback"),
    success.replace("/callback", "/callback2"),
    success.replace(state, state.toUpperCase()),
    success.replace(code, "invalid"),
    success + "&code=" + code,
    success + "&state=" + state,
    success + "&error=1",
    success + "#access_token=secret",
    `${appCallback}?state=${state}&error=1`,
  ]) {
    const result = await openSocialLogin(request, origin, async () => ({ type: "success", url }));
    assert.deepEqual(result, { state, status: "error" });
  }
});

test("브라우저를 닫거나 실행이 실패하면 Expo Go의 미지원 상태와 구분한다", async () => {
  const request = { state, url: authorizationUrl().href };
  for (const type of ["cancel", "dismiss"]) {
    const result = await openSocialLogin(request, origin, async () => ({ type }));
    assert.deepEqual(result, { state, status: "cancel" });
  }
  const failed = await openSocialLogin(request, origin, async () => { throw new Error("secret"); });
  assert.deepEqual(failed, { state, status: "error" });
  assert.deepEqual(await openSocialLogin(request, origin, null), { state, status: "unsupported" });
});
