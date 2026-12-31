import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { getClientLocale, setClientLocale } from "@moviemo/i18n/store";
import type { ArchiveLog, ArchiveMovie, ArchiveResponse } from "@moviemo/types";
import { createArchiveStore } from "../src/archive/store";
import { authMessage } from "../src/auth/messages";
import {
  acceptGuestEmailLink, requestGuestEmailLink, resendEmailChallenge, verifyEmailCode,
} from "../src/auth/email";
import { createAccount, type Account, type SocialProvider } from "../src/auth/account";
import { signInWithSocialProvider, type NativeSocialClient } from "../src/auth/social-sign-in";
import { checkStoredAccount } from "../src/auth/recovery";
import { requestAppleUnlinkCode, signInWithApple, type AppleSignInClient } from "../src/auth/apple-sign-in";
import { loadPublicConfig } from "../src/auth/config";
import { openSocialLogin, type LoginRequest } from "../src/social-login";
import { getWorkspaceAccountAction } from "../src/workspace-account";

const origin = "https://app.example";
const config = { url: "https://movie.supabase.co", key: "sb_publishable_fixture" };
const state = "0123456789abcdef0123456789abcdef";
const code = "ef05b22f-38cd-454c-9aa8-85079c010129";
const guestSignup = {
  guestId: "guest",
  agreements: { ageConfirmed: true, termsAccepted: true, privacyAcknowledged: true },
  signal: new AbortController().signal,
};
const emptyDevice = {
  async read() {
    return { archive: { logs: [], watchlist: [], catalog: [] }, revision: 0 };
  },
};

test("게스트 계정 연결 실패는 오류 코드를 보존하면서 현재 언어로 복구 방법을 알려준다", context => {
  const previousLocale = getClientLocale();
  context.after(() => setClientLocale(previousLocale));
  const failures = [
    { code: "anonymous_provider_disabled", expected: /guest/i },
    { code: "signup_pending", expected: /consent/i },
    { code: "signup_account_mismatch", expected: /sign in/i },
    { code: "device_backup_pending", expected: /backup/i },
  ];
  for (const { code, expected } of failures) {
    const error = Object.freeze({ code });
    setClientLocale("en");
    assert.match(authMessage(error), expected);
    setClientLocale("ko");
    assert.match(authMessage(error), /[가-힣]/);
    assert.equal(error.code, code);
  }
});

function accountResponse(id: string, isAnonymous: boolean, expiresInSeconds = 3600) {
  const payload = Buffer.from(JSON.stringify({
    sub: id, exp: Math.floor(Date.now() / 1000) + expiresInSeconds, is_anonymous: isAnonymous,
  })).toString("base64url");
  return {
    access_token: "e30." + payload + ".e30", refresh_token: "fixture-" + id, token_type: "bearer", expires_in: 3600,
    user: {
      id, email: isAnonymous ? undefined : "member@example.com",
      is_anonymous: isAnonymous, user_metadata: {}, app_metadata: {},
    },
  };
}

function fixture({ guestEnabled = true, sameId = false, idTokenEnabled = true, autoConfirm = false } = {}) {
  const storage = new Map<string, string>();
  const guest = accountResponse("guest", true);
  const member = accountResponse(sameId ? "guest" : "member", false);
  const merges: Headers[] = [];
  const verifications: { email: string; token: string; type: string }[] = [];
  const resends: Request[] = [];
  const challenges: URL[] = [];
  const exchanges: { code_verifier: string; auth_code: string }[] = [];
  const idTokenExchanges: { provider: string; id_token: string; nonce: string; link_identity?: boolean }[] = [];
  const updates: Request[] = [];
  let signups = 0;
  let guestRefreshes = 0;
  let memberLookupError: "session_not_found" | "over_request_rate_limit" | undefined;

  const request: typeof fetch = async (input, init) => {
    const incoming = new Request(input, init);
    const url = new URL(incoming.url);
    if (incoming.url === origin + "/api/archive/merge") {
      merges.push(incoming.headers);
      assert.equal(incoming.method, "GET");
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
        const consentUrl = url.searchParams.get("provider") === "kakao"
          ? "https://kauth.kakao.com/oauth/authorize"
          : "https://accounts.google.com/o/oauth2/v2/auth";
        return Response.json({ url: consentUrl + "?" + query });
      }
      case "/auth/v1/resend":
        resends.push(incoming);
        return Response.json({});
      case "/auth/v1/verify":
        verifications.push(await incoming.json());
        return Response.json(member);
      case "/auth/v1/token":
        if (url.searchParams.get("grant_type") === "refresh_token") {
          const tokens = await incoming.json();
          if (tokens.refresh_token === guest.refresh_token && !sameId) {
            guestRefreshes++;
            return Response.json({ ...guest, refresh_token: "refreshed-guest" });
          }
          return Response.json(member);
        }
        if (url.searchParams.get("grant_type") === "id_token") {
          const exchange = await incoming.json();
          if (exchange.link_identity) {
            assert.equal(incoming.headers.get("authorization"), "Bearer " + guest.access_token);
          }
          idTokenExchanges.push(exchange);
          if (!idTokenEnabled) return Response.json({ error_code: "provider_disabled" }, { status: 400 });
          return Response.json(member);
        }
        exchanges.push(await incoming.json());
        return Response.json(member);
      case "/auth/v1/user":
        if (incoming.method === "GET" && memberLookupError &&
            incoming.headers.get("authorization") === "Bearer " + member.access_token) {
          const status = memberLookupError === "session_not_found" ? 403 : 429;
          return Response.json({ error_code: memberLookupError }, { status });
        }
        if (incoming.method === "PUT") {
          updates.push(incoming);
          if (autoConfirm) return Response.json(member.user);
        }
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

  async function restart() {
    await checkStoredAccount({
      async getItem(key) { return storage.get(key) ?? null; },
    }, "sb-movie-auth-token");
    return start().openSession(emptyDevice);
  }

  function consent(login: LoginRequest) {
    if (!login.linkProvider) challenges.push(new URL(login.url));
    return openSocialLogin(login, origin, async (_, callback) => ({
      type: "success", url: callback + "?state=" + state + "&code=" + code,
    }), config.url);
  }

  return {
    start, restart, consent, merges, challenges, exchanges, idTokenExchanges, verifications, resends,
    guest, member, updates,
    get signups() { return signups; },
    get guestRefreshes() { return guestRefreshes; },
    expireSavedGuestAccess() {
      const key = "sb-movie-auth-token-saved-guest";
      const stored = storage.get(key);
      assert.ok(stored);
      const saved = JSON.parse(stored);
      saved.tokens.access_token = accountResponse("guest", true, -60).access_token;
      storage.set(key, JSON.stringify(saved));
    },
    seedPreviousSignup() {
      storage.set("sb-movie-auth-token-pending-signup", JSON.stringify({
        guestId: guest.user.id,
        method: "email",
        tokens: { access_token: member.access_token, refresh_token: member.refresh_token },
        agreements: guestSignup.agreements,
        termsVersion: "2026-12-29.1",
        privacyVersion: "2026-12-29.1",
      }));
    },
    seedLegacyTransfer() {
      storage.set("sb-movie-auth-token-pending-account", JSON.stringify({
        scope: "account",
        sourceId: guest.user.id,
        targetId: member.user.id,
        tokens: { access_token: member.access_token, refresh_token: member.refresh_token },
      }));
    },
    setMemberLookupError(code?: typeof memberLookupError) { memberLookupError = code; },
  };
}

function socialOptions(account: Account, provider: SocialProvider, authorize: NativeSocialClient["authorize"]) {
  return {
    account, provider, signal: new AbortController().signal,
    client: {
      randomValue: () => "raw-nonce",
      hashNonce: async (nonce: string) => createHash("sha256").update(nonce).digest("hex"),
      authorize,
    },
    confirmBrowserLogin: async () => assert.fail("브라우저 전환을 제안하면 안 돼요."),
    openBrowser: async () => assert.fail("브라우저를 열면 안 돼요."),
  };
}

for (const provider of ["google", "kakao"] as const) {
  test(provider + " 앱 인증은 해시로 시작하고 원본 nonce와 ID 토큰을 교환한 후 승인 전까지 게스트를 유지한다", async () => {
    const scenario = fixture();
    const account = scenario.start();
    await account.openSession(emptyDevice);
    const options = socialOptions(account, provider, async (selected, nonce) => {
      assert.equal(selected, provider);
      assert.equal(nonce, createHash("sha256").update("raw-nonce").digest("hex"));
      return "native-id-token";
    });
    const member = await signInWithSocialProvider(options);
    assert.equal(member?.user.id, "member");
    const [exchange] = scenario.idTokenExchanges;
    assert.equal(exchange.provider, provider);
    assert.equal(exchange.nonce, "raw-nonce");
    assert.equal(exchange.id_token, "native-id-token");
    assert.ok(!exchange.link_identity);
    assert.equal(scenario.challenges.length, 0);
    assert.equal(scenario.exchanges.length, 0);
    assert.equal(scenario.merges.length, 0);
    assert.equal((await scenario.restart())?.user.is_anonymous, true);
  });

  test(provider + " 앱 가입에서는 게스트 계정에 연결하고 기존 ID를 유지한다", async context => {
    const scenario = fixture({ sameId: true });
    const account = scenario.start();
    context.mock.method(globalThis, "fetch", async () => Response.json({ user: { id: "guest" } }));
    await account.openSession(emptyDevice);
    const options = socialOptions(account, provider, async () => "native-id-token");
    const linked = await signInWithSocialProvider({ ...options, signup: guestSignup });
    assert.equal(linked?.user.id, "guest");
    assert.equal(scenario.idTokenExchanges[0].link_identity, true);
    assert.equal((await scenario.restart())?.user.is_anonymous, false);
    assert.equal(scenario.merges.length, 0);
  });
}

test("앱 로그인 취소, 닫힌 화면의 응답, 빈 토큰으로는 브라우저를 열거나 계정을 전환하지 않는다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  await account.openSession(emptyDevice);
  const cancel = socialOptions(account, "google", async () => null);
  assert.equal(await signInWithSocialProvider(cancel), null);
  const decline = socialOptions(account, "kakao", async () => { throw { code: "Cancelled" }; });
  assert.equal(await signInWithSocialProvider(decline), null);
  const controller = new AbortController();
  const late = socialOptions(account, "google", async () => {
    controller.abort();
    return "late-token";
  });
  assert.equal(await signInWithSocialProvider({ ...late, signal: controller.signal }), null);
  const empty = socialOptions(account, "kakao", async () => "");
  await assert.rejects(signInWithSocialProvider(empty), { code: "oauth_failed" });
  assert.equal(scenario.idTokenExchanges.length, 0);
  assert.equal((await scenario.restart())?.user.is_anonymous, true);
});

test("앱 인증이 끝나지 않아도 화면을 닫으면 대기를 해제한다", { timeout: 2000 }, async () => {
  const scenario = fixture();
  const account = scenario.start();
  const controller = new AbortController();
  const options = socialOptions(account, "google", async (_provider, _nonce, signal) => {
    controller.abort();
    assert.equal(signal.aborted, true);
    return new Promise<null>(() => {});
  });
  assert.equal(await signInWithSocialProvider({ ...options, signal: controller.signal }), null);
  assert.equal(scenario.idTokenExchanges.length, 0);
});

test("카카오톡을 사용할 수 없으면 사용자가 브라우저 전환을 선택한 경우에만 기존 로그인을 시작한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  const options = socialOptions(account, "kakao", async () => { throw { code: "social_unavailable" }; });
  const signIn = (approved: boolean) => signInWithSocialProvider({
    ...options,
    confirmBrowserLogin: async () => approved,
    openBrowser: () => account.signInWithProvider("kakao", state, scenario.consent),
  });
  assert.equal(await signIn(false), null);
  assert.equal(scenario.challenges.length, 0);
  assert.equal((await signIn(true))?.user.id, "member");
  assert.equal(scenario.challenges.length, 1);
  assert.equal(scenario.idTokenExchanges.length, 0);
});

const appleCredential = { state, user: "apple-user", identityToken: "id-token", authorizationCode: "fresh-code" };

function appleClient(authorize: AppleSignInClient["authorize"]): AppleSignInClient {
  const randomValues = [state, "raw-nonce"];
  return {
    randomValue: () => randomValues.shift()!,
    hashNonce: async nonce => createHash("sha256").update(nonce).digest("hex"),
    authorize,
  };
}

test("첫 실행에서는 게스트를 한 번만 만들고 다시 열 때는 저장한 같은 계정을 복원한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  const sessions = await Promise.all([account.openSession(emptyDevice), account.openSession(emptyDevice)]);
  for (const session of [...sessions, await scenario.restart()]) {
    assert.equal(session?.user.id, "guest");
    assert.equal(session?.user.is_anonymous, true);
  }
  assert.equal(scenario.signups, 1);
  const disabled = fixture({ guestEnabled: false });
  assert.equal(await disabled.start().openSession(emptyDevice), null);
  assert.equal(disabled.signups, 1);
});

test("설치 직후 첫 관람을 게스트 세션으로 저장하고 재실행한 같은 계정에서 불러온다", async () => {
  const scenario = fixture();
  const guest = await scenario.start().openSession(emptyDevice);
  assert.ok(guest?.user.is_anonymous);
  const movie: ArchiveMovie = {
    id: "1", title: "여름", originalTitle: "", year: 2025, description: "", poster: "/images/poster-placeholder.svg",
    genres: [], source: "tmdb", rating: null, runtime: 100, director: null, detailLoaded: true,
  };
  const log: ArchiveLog = {
    id: "first", movieId: movie.id, rating: 4, review: "다시 보고 싶다", spoiler: false,
    themes: {}, createdAt: "2026-12-01T00:00:00.000Z", watchedOn: "2026-12-01",
  };
  let saved: ArchiveResponse = await emptyDevice.read();
  type RequestArchive = Parameters<typeof createArchiveStore>[0];
  const request: RequestArchive = async <T>(path: string, token: string, options: Parameters<RequestArchive>[2]) => {
    assert.equal(token, guest.access_token);
    if (options.method === "PUT") {
      assert.equal(path, "/api/archive/log");
      assert.deepEqual(options.body, { movie, log, revision: 0 });
      saved = { revision: 1, archive: { logs: [log], catalog: [movie], watchlist: [] } };
      return { revision: 1, movie, log } as T;
    }
    assert.equal(path, "/api/archive");
    return saved as T;
  };

  const store = createArchiveStore(request, guest.access_token);
  await store.refresh();
  assert.equal(await store.saveRecord(movie, log), true);
  store.stop();

  const restored = await scenario.restart();
  assert.equal(restored?.user.id, guest.user.id);
  const reopened = createArchiveStore(request, restored?.access_token);
  await reopened.refresh();
  assert.deepEqual(reopened.getSnapshot().archive.logs, [log]);
  assert.equal(scenario.signups, 1);
});

test("첫 실행 중 공개 설정 조회만 일시적인 네트워크·서버 오류에 한 번 재시도한다", async t => {
  const previousEnv = process.env;
  process.env = { ...previousEnv };
  t.after(() => { process.env = previousEnv; });
  delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  for (const failure of ["offline", "gateway"]) {
    let requests = 0;
    const loaded = await loadPublicConfig(origin, false, async url => {
      assert.equal(url, origin + "/api/auth/mobile-config");
      requests++;
      if (requests === 1) {
        if (failure === "offline") throw new TypeError("Network request failed");
        return new Response(null, { status: 503 });
      }
      return Response.json(config);
    });
    assert.deepEqual(loaded, config);
    assert.equal(requests, 2);
  }

  for (const status of [403, 429, 503]) {
    let requests = 0;
    await assert.rejects(loadPublicConfig(origin, false, async () => {
      requests++;
      return new Response(null, { status });
    }), { code: "supabase_not_configured" });
    assert.equal(requests, status === 503 ? 2 : 1);
  }
});

test("인증 준비 중에는 계정 연결을 유도하지 않고, 게스트와 회원은 모두 프로필로 이동한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  const openingSession = account.openSession(emptyDevice);
  assert.equal(getWorkspaceAccountAction({ loading: true, session: null }), "loading");
  const guest = await openingSession;
  assert.equal(getWorkspaceAccountAction({ loading: true, session: guest }), "loading");
  assert.equal(getWorkspaceAccountAction({ loading: false, session: guest }), "profile");

  const member = await account.signInWithProvider("google", state, scenario.consent);
  assert.equal(getWorkspaceAccountAction({ loading: false, session: member }), "profile");
  assert.equal(getWorkspaceAccountAction({ loading: false, session: null }), "settings");
  assert.equal(getWorkspaceAccountAction({ loading: false, session: null, sessionFailed: true }), "retry");
  assert.equal(getWorkspaceAccountAction({ loading: true, session: null, sessionFailed: true }), "loading");
});

test("기기 보관함을 읽지 못한 경우 게스트 계정을 새로 만들지 않는다", async () => {
  const scenario = fixture();
  await assert.rejects(scenario.start().openSession({
    async read() { throw new Error("device locked"); },
  }), /device locked/);
  assert.equal(scenario.signups, 0);
});

test("필수 동의 전에는 소셜 인증 창을 열거나 게스트 계정을 전환하지 않는다", async () => {
  const scenario = fixture({ sameId: true });
  const account = scenario.start();
  await account.openSession(emptyDevice);
  const signup = { ...guestSignup, agreements: { ...guestSignup.agreements, termsAccepted: false } };
  const client = appleClient(async () => assert.fail("승인 창이 열리면 안 돼요."));
  const missingConsent = { code: "CONSENT_REQUIRED" };
  await assert.rejects(signInWithApple(account, client, signup.signal, signup), missingConsent);
  const native = socialOptions(account, "kakao", async () => assert.fail("카카오톡을 열면 안 돼요."));
  await assert.rejects(signInWithSocialProvider({ ...native, signup }), missingConsent);
  await assert.rejects(account.signInWithProvider("google", state, scenario.consent, signup), missingConsent);
  assert.equal(scenario.challenges.length, 0);
  assert.equal((await scenario.restart())?.user.is_anonymous, true);
});

test("Apple로 처음 가입할 때 게스트 토큰과 연결 요청을 보내고 같은 ID를 유지한다", async context => {
  const scenario = fixture({ sameId: true });
  context.mock.method(globalThis, "fetch", async () => Response.json({ user: { id: "guest" } }));
  const account = scenario.start();
  await account.openSession(emptyDevice);
  const client = appleClient(async () => appleCredential);
  const linked = await signInWithApple(account, client, guestSignup.signal, guestSignup);
  assert.equal(linked?.user.id, "guest");
  assert.equal(scenario.idTokenExchanges[0].link_identity, true);
  assert.equal((await scenario.restart())?.user.is_anonymous, false);
  assert.equal(scenario.merges.length, 0);
});

test("Apple은 해시로 인증하고 원본 nonce로 Supabase에 로그인한 뒤 사용자 승인 시에만 세션을 저장한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  const client = appleClient(async options => {
    assert.deepEqual(options, {
      state, requestEmail: true, nonce: createHash("sha256").update("raw-nonce").digest("hex"),
    });
    return appleCredential;
  });
  const member = await signInWithApple(account, client, new AbortController().signal);
  assert.ok(member);
  assert.equal(scenario.idTokenExchanges.length, 1);
  const [exchange] = scenario.idTokenExchanges;
  assert.equal(exchange.provider, "apple");
  assert.equal(exchange.id_token, appleCredential.identityToken);
  assert.equal(exchange.nonce, "raw-nonce");
  assert.ok(!JSON.stringify(exchange).includes(appleCredential.authorizationCode));
  assert.equal(scenario.challenges.length, 0);
  assert.equal((await account.auth.getSession()).data.session, null);
  assert.equal(await scenario.start().guests.open({ createAnonymous: false }), null);
  await account.acceptSession(member);
  assert.equal((await scenario.start().guests.open())?.user.id, "member");
  assert.equal(scenario.merges.length, 0);
});

test("Apple 인증 취소, 닫힌 화면의 응답, 잘못된 state와 빈 토큰은 교환하지 않고 게스트 기록을 유지한다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  await account.guests.open();
  const controller = new AbortController();
  const attempt = (authorize: AppleSignInClient["authorize"]) =>
    signInWithApple(account, appleClient(authorize), controller.signal);
  assert.equal(await attempt(async () => { throw { code: "ERR_REQUEST_CANCELED" }; }), null);
  for (const invalid of [{ state: null }, { state: "other" }, { identityToken: null }, { user: "" }]) {
    await assert.rejects(attempt(async () => ({ ...appleCredential, ...invalid })), { code: "apple_sign_in_failed" });
  }
  assert.equal(await attempt(async () => {
    controller.abort();
    return appleCredential;
  }), null);
  assert.equal(scenario.idTokenExchanges.length, 0);
  assert.equal(scenario.merges.length, 0);
  assert.equal((await scenario.start().guests.open())?.user.id, "guest");
});

test("Apple 제공자 비활성화와 익명 세션 응답은 로그인 완료로 처리하지 않는다", async () => {
  for (const idTokenEnabled of [false, true]) {
    const scenario = fixture({ idTokenEnabled });
    scenario.member.user.is_anonymous = true;
    const client = appleClient(async () => appleCredential);
    await assert.rejects(signInWithApple(scenario.start(), client, new AbortController().signal), {
      code: idTokenEnabled ? "apple_sign_in_failed" : "apple_not_configured",
    });
    assert.equal(await scenario.start().guests.open({ createAnonymous: false }), null);
  }
});

test("탈퇴 인증은 이메일을 다시 요청하지 않고 같은 Apple 계정의 새 코드만 돌려준다", async () => {
  const client = appleClient(async options => {
    assert.equal(options.requestEmail, false);
    return appleCredential;
  });
  assert.equal(await requestAppleUnlinkCode(client, "apple-user"), "fresh-code");
  await assert.rejects(requestAppleUnlinkCode(appleClient(async () => appleCredential), "other"), {
    code: "apple_account_mismatch",
  });
  const noCode = appleClient(async () => ({ ...appleCredential, authorizationCode: null }));
  await assert.rejects(requestAppleUnlinkCode(noCode, "apple-user"), { code: "apple_sign_in_failed" });
});

for (const provider of ["google", "kakao"] as const) {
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
    assert.equal(query.get("redirect_to"), origin + "/auth/callback#moviemo_state=" + state);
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

test("기기 기록이 있으면 자동 가입하지 않고 백업을 미룬 회원은 원본 업로드 없이 복원한다", async context => {
  const scenario = fixture();
  const account = scenario.start();
  const upload = context.mock.method(globalThis, "fetch", async () => assert.fail("기기 기록 업로드"));
  const device = {
    async read() {
      return { archive: { watchlist: ["saved-movie"], logs: [], catalog: [] }, revision: 1 };
    },
  };
  assert.equal(await account.openSession(device), null);
  const member = await account.signInWithProvider("google", state, scenario.consent);
  await account.acceptSession(member);
  const restored = await scenario.start().openSession(device);
  assert.equal(restored?.user.id, "member");
  assert.equal(scenario.signups, 0);
  assert.equal(scenario.merges.length, 0);
  assert.equal(upload.mock.callCount(), 0);
});

for (const provider of ["google", "kakao"] as const) {
  test(provider + " 기존 회원으로 로그인해도 원래 게스트를 보존하고 로그아웃하면 복원한다", async () => {
    const scenario = fixture();
    const account = scenario.start();
    const original = await account.openSession(emptyDevice);
    assert.equal(original?.user.id, "guest");
    const member = await account.signInWithProvider(provider, state, scenario.consent);
    assert.equal((await scenario.restart())?.user.id, "guest");
    await account.acceptSession(member, "guest");
    const restarted = scenario.start();
    assert.equal((await restarted.openSession(emptyDevice))?.user.id, "member");
    assert.equal((await restarted.auth.signOut({ scope: "local" })).error, null);
    const returned = await scenario.restart();
    assert.equal(returned?.user.id, original?.user.id);
    assert.equal(returned?.user.is_anonymous, true);
    assert.equal(scenario.signups, 1);
    assert.equal(scenario.merges.length, 0);
  });
}

test("오래 로그인한 회원이 로그아웃하면 원래 게스트의 인증을 갱신하고 같은 ID로 돌아간다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  await account.openSession(emptyDevice);
  const member = await account.signInWithProvider("google", state, scenario.consent);
  await account.acceptSession(member, "guest");
  scenario.expireSavedGuestAccess();
  assert.equal((await account.auth.signOut({ scope: "local" })).error, null);
  const guest = await scenario.restart();
  assert.equal(guest?.user.id, "guest");
  assert.equal(guest?.user.is_anonymous, true);
  assert.equal(guest?.refresh_token, "refreshed-guest");
  assert.equal(scenario.guestRefreshes, 1);
  assert.equal(scenario.signups, 1);
  assert.equal(scenario.merges.length, 0);
});

test("구버전의 완료 여부 조회는 처음 승인한 회원으로만 재인증하고 새 병합을 요청하지 않는다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  await account.openSession(emptyDevice);
  scenario.seedLegacyTransfer();
  scenario.setMemberLookupError("session_not_found");
  const restarted = scenario.start();
  assert.equal((await restarted.openSession(emptyDevice))?.user.is_anonymous, true);
  assert.equal(restarted.guests.recoveryLoginRequired, true);
  const member = await restarted.signInWithProvider("google", state, scenario.consent);
  const otherMember = { ...member, user: { ...member.user, id: "other" } };
  await assert.rejects(restarted.acceptSession(otherMember, "guest"), { code: "merge_conflict" });
  assert.equal(scenario.merges.length, 0);

  scenario.setMemberLookupError();
  const confirmed = await restarted.signInWithProvider("google", state, scenario.consent);
  assert.equal((await restarted.acceptSession(confirmed, "guest")).user.id, "member");
  assert.equal(restarted.guests.recoveryLoginRequired, false);
  assert.equal(scenario.merges.length, 1);
});

test("가입 복원 중 일시 오류는 대기값을 지키고 세션 폐기 후에는 같은 ID로만 동의를 저장한다", async context => {
  const scenario = fixture({ sameId: true });
  const account = scenario.start();
  await account.openSession(emptyDevice);
  let offline = true;
  const membership = context.mock.method(globalThis, "fetch", async (url: string) => {
    if (offline) throw new Error("offline");
    if (url === origin + "/api/auth/me") {
      return Response.json({ error: { code: "SIGNUP_CONSENT_REQUIRED" } }, { status: 403 });
    }
    assert.equal(url, origin + "/api/auth/signup-consent");
    return new Response(null, { status: 204 });
  });
  await assert.rejects(account.signInWithProvider("google", state, scenario.consent, guestSignup), {
    code: "signup_pending",
  });
  offline = false;
  scenario.setMemberLookupError("over_request_rate_limit");
  const limited = scenario.start();
  await assert.rejects(limited.openSession(emptyDevice), { code: "over_request_rate_limit" });
  assert.equal(limited.signupLoginRequired, false);

  scenario.setMemberLookupError("session_not_found");
  const restarted = scenario.start();
  assert.equal((await restarted.openSession(emptyDevice))?.user.is_anonymous, true);
  assert.equal(restarted.signupLoginRequired, true);
  scenario.setMemberLookupError();
  const confirmed = await restarted.signInWithProvider("google", state, scenario.consent);
  const otherMember = { ...confirmed, user: { ...confirmed.user, id: "other" } };
  await assert.rejects(restarted.resumeGuestSignup(otherMember, guestSignup.signal), {
    code: "signup_account_mismatch",
  });
  await assert.rejects(restarted.acceptSession(otherMember, "guest"), { code: "account_changed" });
  assert.equal(membership.mock.callCount(), 1);
  assert.equal(restarted.signupLoginRequired, true);
  const linked = await restarted.resumeGuestSignup(confirmed, guestSignup.signal);
  assert.ok(linked);
  assert.equal(linked.user.id, "guest");
  assert.equal(linked.user.is_anonymous, false);
  assert.equal(restarted.signupLoginRequired, false);
  assert.equal((await scenario.restart())?.user.is_anonymous, false);
  assert.equal(membership.mock.callCount(), 3);
  assert.equal(scenario.merges.length, 0);
  assert.equal(scenario.signups, 1);
});

for (const provider of ["google", "kakao"] as const) {
  test(provider + " 신규 연결은 동의를 저장하고 게스트의 ID를 유지한다", async context => {
    const scenario = fixture({ sameId: true });
    const membership = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
      assert.equal(new Headers(init.headers).get("Authorization"), "Bearer " + scenario.member.access_token);
      if (url === origin + "/api/auth/me") {
        return Response.json({ error: { code: "SIGNUP_CONSENT_REQUIRED" } }, { status: 403 });
      }
      assert.equal(url, origin + "/api/auth/signup-consent");
      assert.equal(JSON.parse(String(init.body)).privacyAcknowledged, true);
      return new Response(null, { status: 204 });
    });
    const account = scenario.start();
    await account.openSession(emptyDevice);
    const linked = await account.signInWithProvider(provider, state, scenario.consent, guestSignup);
    assert.equal(membership.mock.callCount(), 2);
    assert.equal(linked.user.id, "guest");
    assert.equal(linked.user.is_anonymous, false);
    assert.equal((await scenario.restart())?.user.is_anonymous, false);
    const query = scenario.challenges[0].searchParams;
    assert.equal(query.get("code_challenge_method"), "s256");
    assert.equal(query.get("scope"), provider === "kakao" ? "profile_nickname,profile_image" : null);
    assert.equal(scenario.merges.length, 0);
  });
}

test("이메일 신규 연결은 기존 게스트에 인증을 요청하고 확인 후 동의와 비밀번호를 저장한다", async context => {
  const scenario = fixture({ sameId: true });
  const account = scenario.start();
  await account.openSession(emptyDevice);
  const client = await account.createLinkCandidate(guestSignup);
  const challenge = {
    client, state, purpose: "signup" as const, email: "member@example.com", guestId: "guest",
    agreements: { ageConfirmed: true, termsAccepted: true, privacyAcknowledged: true },
  };
  assert.equal(await requestGuestEmailLink(challenge, origin), null);
  assert.equal(scenario.updates[0].headers.get("authorization"), "Bearer " + scenario.guest.access_token);
  const request = await scenario.updates[0].json();
  assert.equal(request.email, challenge.email);
  assert.equal("password" in request, false);
  assert.equal((await scenario.restart())?.user.is_anonymous, true);
  await resendEmailChallenge(challenge, origin, state, 0);
  assert.equal((await scenario.resends[0].json()).type, "email_change");
  const verified = await verifyEmailCode(challenge, "123456");
  assert.equal(scenario.verifications[0].type, "email_change");
  const membership = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer " + verified.access_token);
    if (url === origin + "/api/auth/me") {
      return Response.json({ error: { code: "SIGNUP_CONSENT_REQUIRED" } }, { status: 403 });
    }
    assert.equal(url, origin + "/api/auth/signup-consent");
    assert.equal(JSON.parse(String(init.body)).termsAccepted, true);
    return new Response(null, { status: 204 });
  });
  const signal = new AbortController().signal;
  for (const mismatch of [{ guestId: "other" }, { email: "other@example.com" }]) {
    await assert.rejects(acceptGuestEmailLink(account, { ...challenge, ...mismatch }, verified, signal), {
      code: "account_changed",
    });
  }
  assert.equal(membership.mock.callCount(), 0);
  await acceptGuestEmailLink(account, challenge, verified, signal);
  assert.equal(membership.mock.callCount(), 2);
  await account.auth.updateUser({ password: "test-password" });
  assert.equal(scenario.updates[1].headers.get("authorization"), "Bearer " + verified.access_token);
  const restored = await scenario.restart();
  assert.equal(restored?.user.id, "guest");
  assert.equal(restored?.user.is_anonymous, false);
  assert.equal(scenario.signups, 1);
  assert.equal(scenario.merges.length, 0);
});

test("이메일 인증 직후 동의 서버가 중단되면 회원 전환을 미루고 재실행 시 인증번호 없이 복구한다", async context => {
  const scenario = fixture({ sameId: true });
  const account = scenario.start();
  await account.openSession(emptyDevice);
  const challenge = {
    client: await account.createLinkCandidate(guestSignup), state, purpose: "signup" as const,
    guestId: "guest", email: "member@example.com", agreements: guestSignup.agreements,
  };
  await requestGuestEmailLink(challenge, origin);
  const verified = await verifyEmailCode(challenge, "123456");
  let offline = true;
  context.mock.method(globalThis, "fetch", async (url: string) => {
    if (offline) throw new Error("offline");
    if (url === origin + "/api/auth/me") {
      return Response.json({ error: { code: "SIGNUP_CONSENT_REQUIRED" } }, { status: 403 });
    }
    assert.equal(url, origin + "/api/auth/signup-consent");
    return new Response(null, { status: 204 });
  });
  await assert.rejects(acceptGuestEmailLink(account, challenge, verified, guestSignup.signal), {
    code: "signup_pending",
  });
  assert.equal((await account.auth.getSession()).data.session?.user.is_anonymous, true);
  offline = false;
  const restarted = scenario.start();
  const linked = await restarted.openSession(emptyDevice);
  assert.equal(linked?.user.id, "guest");
  assert.equal(linked?.user.is_anonymous, false);
  assert.equal(restarted.passwordSetupUserId, "guest");
  assert.equal(scenario.verifications.length, 1);
  assert.equal(scenario.signups, 1);
});

test("약관이 바뀌면 이메일 인증은 보존하고 같은 ID로 새 동의를 받은 뒤 비밀번호 설정을 안내한다", async context => {
  const scenario = fixture({ sameId: true });
  await scenario.start().openSession(emptyDevice);
  scenario.seedPreviousSignup();
  const membership = context.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === origin + "/api/auth/me") {
      return Response.json({ error: { code: "SIGNUP_CONSENT_REQUIRED" } }, { status: 403 });
    }
    assert.equal(url, origin + "/api/auth/signup-consent");
    return new Response(null, { status: 204 });
  });
  const restarted = scenario.start();
  assert.equal((await restarted.openSession(emptyDevice))?.user.is_anonymous, true);
  assert.equal(restarted.signupConsentMember?.user.id, "guest");
  assert.equal(membership.mock.callCount(), 0);

  const retry = scenario.start();
  await retry.openSession(emptyDevice);
  const member = retry.signupConsentMember;
  assert.ok(member);
  await assert.rejects(retry.resumeGuestSignup({ ...member, user: { ...member.user, id: "other" } },
    guestSignup.signal, guestSignup.agreements), { code: "signup_account_mismatch" });
  assert.equal(membership.mock.callCount(), 0);
  const linked = await retry.resumeGuestSignup(member, guestSignup.signal, guestSignup.agreements);
  assert.equal(linked?.user.is_anonymous, false);
  assert.equal(retry.passwordSetupUserId, "guest");
  assert.equal(retry.signupConsentMember, undefined);
  assert.equal(membership.mock.callCount(), 2);
  assert.equal(scenario.signups, 1);
  assert.equal(scenario.merges.length, 0);
});

async function openPreviousSignup() {
  const scenario = fixture({ sameId: true });
  await scenario.start().openSession(emptyDevice);
  scenario.seedPreviousSignup();
  const account = scenario.start();
  await account.openSession(emptyDevice);
  const member = account.signupConsentMember;
  assert.ok(member);
  return { scenario, account, member };
}

test("재동의 중 탈퇴한 계정은 가입 대기와 기기 세션을 지우고 재실행해도 동의 화면을 열지 않는다", async () => {
  const { scenario, account, member } = await openPreviousSignup();
  await account.clearWithdrawnSignup(member.user.id);
  assert.equal(account.signupConsentMember, undefined);
  assert.equal(account.signupLoginRequired, false);
  assert.equal((await account.auth.getSession()).data.session, null);

  const reopened = scenario.start();
  assert.equal((await reopened.openSession(emptyDevice))?.user.is_anonymous, true);
  assert.equal(scenario.signups, 2);
  assert.equal(reopened.signupConsentMember, undefined);
  assert.equal(reopened.signupLoginRequired, false);
});

test("다른 회원의 탈퇴로 현재 게스트와 재동의 대기를 지우지 않는다", async () => {
  const { scenario, account } = await openPreviousSignup();
  await account.clearWithdrawnSignup("different-member");
  assert.equal(account.signupConsentMember?.user.id, "guest");
  assert.equal(account.signupLoginRequired, true);
  assert.equal((await account.auth.getSession()).data.session?.user.id, "guest");

  const reopened = scenario.start();
  await reopened.openSession(emptyDevice);
  assert.equal(reopened.signupConsentMember?.user.id, "guest");
  assert.equal(scenario.signups, 1);
});

test("탈퇴 응답 전에 다른 계정으로 전환되면 새 계정을 로그아웃하지 않는다", async context => {
  const { account, member } = await openPreviousSignup();
  const other = fixture();
  const otherMember = await other.start().signInWithProvider("google", state, other.consent);
  assert.notEqual(otherMember.user.id, member.user.id);
  context.mock.method(account.auth, "getSession", async () => ({ data: { session: otherMember }, error: null }));
  const signOut = context.mock.method(account.auth, "signOut");

  await account.clearWithdrawnSignup(member.user.id);
  assert.equal(account.signupConsentMember, undefined);
  assert.equal(account.signupLoginRequired, false);
  assert.equal(signOut.mock.callCount(), 0);
});

test("구버전 가입 토큰이 만료돼도 재인증만으로 새 약관 동의를 제출하지 않는다", async context => {
  const scenario = fixture({ sameId: true });
  await scenario.start().openSession(emptyDevice);
  scenario.seedPreviousSignup();
  scenario.setMemberLookupError("session_not_found");
  const membership = context.mock.method(globalThis, "fetch", async () => {
    throw new Error("새 약관 동의가 필요하다");
  });
  const restarted = scenario.start();
  assert.equal((await restarted.openSession(emptyDevice))?.user.is_anonymous, true);
  assert.equal(restarted.signupLoginRequired, true);
  scenario.setMemberLookupError();
  const member = await restarted.signInWithProvider("google", state, scenario.consent);
  assert.equal(await restarted.resumeGuestSignup(member, guestSignup.signal), null);
  assert.equal(restarted.signupConsentMember?.user.id, "guest");
  assert.equal(membership.mock.callCount(), 0);
});

test("이메일 자동 확인 환경에서는 회원 토큰을 갱신하고 인증번호를 기다리지 않는다", async () => {
  const scenario = fixture({ sameId: true, autoConfirm: true });
  const account = scenario.start();
  await account.openSession(emptyDevice);
  const linked = await requestGuestEmailLink({
    client: await account.createLinkCandidate(guestSignup), state, purpose: "signup",
    guestId: "guest", email: "member@example.com",
  }, origin);
  assert.equal(linked?.user.id, "guest");
  assert.equal(linked?.user.is_anonymous, false);
  assert.equal(scenario.verifications.length, 0);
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
  assert.equal(new URL(request.url).searchParams.get("redirect_to"), origin + "/auth/callback#moviemo_state=" + nextState);
  const body = await request.json();
  assert.equal(body.type, "signup");
  assert.equal(body.email, email);
  assert.equal("agreements" in body, false);
});

test("기기 전용 티어표 초안만 있어도 새 게스트를 만들거나 다른 계정에 자동 연결하지 않는다", async () => {
  const scenario = fixture();
  const account = scenario.start();
  assert.equal(await account.openSession(emptyDevice, async () => true), null);
  assert.equal(scenario.signups, 0);
});
