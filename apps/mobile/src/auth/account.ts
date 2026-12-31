import { AuthClient, type Session, type SupportedStorage } from "@supabase/supabase-js";
import { createGuestSessionManager, requiresSessionReauthentication } from "@moviemo/api-client/guest-session";
import { signupDocuments } from "@moviemo/domain/signup-documents";
import { authFailure, type PublicConfig } from "./config";
import { hasAllAgreements, prepareMembership, type Agreements } from "./membership";
import { hasDeviceRecords, type LocalArchive } from "../archive/device-archive";
import { createMobileAuthRedirect, type LoginRequest, type LoginResult } from "../social-login";

export type SocialProvider = "google" | "kakao";
export type GuestSignup = { guestId: string; agreements: Agreements };
type Tokens = Pick<Session, "access_token" | "refresh_token">;
type Storage = SupportedStorage & { requireAvailable: () => Promise<void> };
type PendingSignup = GuestSignup & {
  tokens: Tokens;
  method: "email" | "social";
  termsVersion: string;
  privacyVersion: string;
};

function hasCurrentDocuments(pending: PendingSignup) {
  return pending.termsVersion === signupDocuments.termsVersion &&
    pending.privacyVersion === signupDocuments.privacyVersion;
}

function readPendingSignup(stored: string): PendingSignup {
  try {
    const pending = JSON.parse(stored);
    const agreements = pending?.agreements;
    if (typeof pending?.guestId !== "string" || !pending.guestId ||
        !["email", "social"].includes(pending.method) ||
        typeof pending.tokens?.access_token !== "string" || !pending.tokens.access_token ||
        typeof pending.tokens?.refresh_token !== "string" || !pending.tokens.refresh_token ||
        agreements?.termsAccepted !== true || agreements.ageConfirmed !== true ||
        agreements.privacyAcknowledged !== true) {
      throw new Error();
    }
    return pending;
  } catch {
    throw authFailure("session_storage_unavailable");
  }
}

async function installSession(auth: InstanceType<typeof AuthClient>, tokens: Tokens) {
  const { data, error } = await auth.setSession({
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
  });
  if (error) throw error;
  if (!data.session) throw authFailure("account_changed");
  return data.session;
}

export function createAccount(
  origin: string,
  config: PublicConfig,
  storage: Storage,
  request = fetch,
  onDraftTransfer?: (sourceId: string, targetId: string) => Promise<void>,
) {
  const storageKey = "sb-" + new URL(config.url).hostname.split(".")[0] + "-auth-token";
  const options = {
    url: config.url + "/auth/v1",
    headers: { apikey: config.key, Authorization: "Bearer " + config.key },
    flowType: "pkce" as const,
    detectSessionInUrl: false,
    autoRefreshToken: false,
    fetch: (input: RequestInfo | URL, init?: RequestInit) => request(input, {
      ...init,
      signal: init?.signal ?? AbortSignal.timeout(25_000),
      redirect: "error",
    }),
  };
  const auth = new AuthClient({ ...options, storageKey, storage, persistSession: true });
  const pendingSignupKey = storageKey + "-pending-signup";
  let signupAwaitingLogin: PendingSignup | undefined;
  let signupConsentMember: Session | undefined;
  let passwordSetupUserId: string | undefined;

  // 인증 중인 계정이 현재 세션을 덮어쓰지 않도록 로그인과 인증번호 교환은 메모리에서 처리한다.
  function createCandidate() {
    return new AuthClient({ ...options, storageKey: storageKey + "-candidate", persistSession: false });
  }

  const guests = createGuestSessionManager({
    auth,
    storage,
    storageKey,
    requireStorage: storage.requireAvailable,
    onDraftTransfer,
    request: (path, init) => request(origin + path, init),
    validateSession: tokens => installSession(createCandidate(), tokens),
  });

  async function completeGuestSignup(
    signup: GuestSignup, member: Session, method: "email" | "social", signal: AbortSignal,
  ) {
    const { guestId, agreements } = signup;
    if (!hasAllAgreements(agreements)) throw authFailure("CONSENT_REQUIRED");
    if (member.user.id !== guestId || member.user.is_anonymous !== false) throw authFailure("account_changed");
    await guests.requireLinkableGuest(guestId);
    // 인증번호는 일회용이다. 동의 저장이 끊기더라도 동일한 가입만 재시도하도록
    // 암호화된 대기 항목을 따로 둔다. 가입 동의 확인 전에는 앱 세션을 전환하지 않는다.
    const tokens = { access_token: member.access_token, refresh_token: member.refresh_token };
    await storage.setItem(pendingSignupKey, JSON.stringify({
      guestId, method, tokens, agreements, ...signupDocuments,
    }));
    try {
      const status = await prepareMembership(origin, member, signal, agreements);
      if (signal.aborted || status !== "ready") throw authFailure("CONSENT_REQUIRED");
      const linked = await guests.acceptLinkedSession(guestId, member);
      await storage.removeItem(pendingSignupKey);
      signupAwaitingLogin = undefined;
      signupConsentMember = undefined;
      return linked;
    } catch {
      throw authFailure("signup_pending");
    }
  }

  async function resumeGuestSignup(member: Session, signal: AbortSignal, renewedAgreements?: Agreements) {
    const pending = signupAwaitingLogin;
    if (!pending) throw authFailure("account_changed");
    if (member.user.id !== pending.guestId || member.user.is_anonymous !== false) {
      throw authFailure("signup_account_mismatch");
    }
    // 버전 변경 전의 체크값은 재사용하지 않고 재인증으로 갱신된 토큰만 보관한다.
    if (!hasCurrentDocuments(pending) && !renewedAgreements) {
      const tokens = { access_token: member.access_token, refresh_token: member.refresh_token };
      await storage.setItem(pendingSignupKey, JSON.stringify({ ...pending, tokens }));
      signupConsentMember = member;
      return null;
    }
    const signup = { guestId: pending.guestId, agreements: renewedAgreements ?? pending.agreements };
    const linked = await completeGuestSignup(signup, member, pending.method, signal);
    if (pending.method === "email") passwordSetupUserId = linked.user.id;
    return linked;
  }

  async function signOutWithdrawnUser(userId: string) {
    const { data, error } = await auth.getSession();
    if (error) throw error;
    if (data.session?.user.id !== userId) return;

    const { error: signOutError } = await auth.signOut({ scope: "local" });
    if (signOutError) {
      // 기기에서 로그아웃된 뒤 서버의 토큰 폐기 요청만 실패할 수도 있다.
      const current = await auth.getSession();
      if (current.error || current.data.session?.user.id === userId) throw signOutError;
    }
  }

  async function clearWithdrawnSignup(userId: string) {
    if (signupAwaitingLogin?.guestId !== userId || signupConsentMember?.user.id !== userId) return;
    signupAwaitingLogin = undefined;
    signupConsentMember = undefined;
    try {
      const stored = await storage.getItem(pendingSignupKey);
      if (stored && readPendingSignup(stored).guestId === userId) {
        await storage.removeItem(pendingSignupKey);
      }
    } finally {
      // 재동의 중에는 같은 ID의 게스트 세션이 남아 있다. 그사이 바뀐 계정은 유지한다.
      await signOutWithdrawnUser(userId);
    }
  }

  async function openSession(
    deviceArchive: Pick<LocalArchive, "read">,
    hasDeviceTierDraft?: () => Promise<boolean>,
  ) {
    // 복원할 계정이 없을 때만 검사한다. 기기에 남은 기록은 백업을 승인하기 전까지 그대로 연다.
    const restored = await guests.open({
      createAnonymous: async () => {
        if (hasDeviceRecords(await deviceArchive.read())) return false;
        return !(await hasDeviceTierDraft?.());
      },
    });
    const stored = await storage.getItem(pendingSignupKey);
    if (!stored) return restored;
    const pending = readPendingSignup(stored);
    if (pending.guestId !== restored?.user.id) {
      await storage.removeItem(pendingSignupKey);
      return restored;
    }
    const signal = new AbortController().signal;
    if (restored.user.is_anonymous) {
      let member: Session;
      try {
        member = await installSession(createCandidate(), pending.tokens);
      } catch (error) {
        if (!requiresSessionReauthentication(error)) throw error;
        // 가입 시 확인한 ID와 동의를 그대로 두고, 해당 계정의 인증만 다시 받는다.
        signupAwaitingLogin = pending;
        return restored;
      }
      signupAwaitingLogin = pending;
      const linked = await resumeGuestSignup(member, signal);
      return linked ?? restored;
    }
    // SDK가 이미 회원으로 갱신했다면 바뀐 문서의 동의는 MembershipBoundary에서 다시 받는다.
    if (hasCurrentDocuments(pending)) {
      const status = await prepareMembership(origin, restored, signal, pending.agreements);
      if (status !== "ready") throw authFailure("CONSENT_REQUIRED");
    }
    await storage.removeItem(pendingSignupKey);
    if (pending.method === "email") passwordSetupUserId = restored.user.id;
    return restored;
  }

  async function createLinkCandidate({ guestId, agreements }: GuestSignup) {
    if (signupAwaitingLogin) throw authFailure("account_changed");
    if (!hasAllAgreements(agreements)) throw authFailure("CONSENT_REQUIRED");
    const guest = await guests.requireLinkableGuest(guestId);
    const candidate = createCandidate();
    const linked = await installSession(candidate, guest);
    if (!linked.user.is_anonymous || linked.user.id !== guestId) {
      throw authFailure("account_changed");
    }
    return candidate;
  }

  async function acceptSession(member: Session, guestId?: string) {
    if (signupAwaitingLogin || member.user.is_anonymous) throw authFailure("account_changed");
    if (guestId) return guests.signInSeparately(guestId, member);
    const { data, error } = await auth.getSession();
    if (error) throw error;
    if (data.session) throw authFailure("account_changed");
    return installSession(auth, member);
  }

  async function signInWithProvider(
    provider: SocialProvider,
    state: string,
    openBrowser: (request: LoginRequest) => Promise<LoginResult>,
    signup?: GuestSignup & { signal: AbortSignal },
  ) {
    const candidate = signup ? await createLinkCandidate(signup) : createCandidate();

    const credentials = {
      provider,
      options: {
        redirectTo: createMobileAuthRedirect(origin, state).href,
        queryParams: provider === "kakao" ? { scope: "profile_nickname,profile_image" } : undefined,
        skipBrowserRedirect: true,
      },
    };
    const { data, error } = signup
      ? await candidate.linkIdentity(credentials)
      : await candidate.signInWithOAuth(credentials);
    if (error) throw error;
    if (!data.url) throw authFailure("oauth_failed");

    const reply = await openBrowser({ state, url: data.url, linkProvider: signup ? provider : undefined });
    if (reply.state !== state) throw authFailure("oauth_failed");
    if (reply.status !== "success") {
      if (signup && reply.status === "error") throw authFailure("link_failed");
      throw authFailure(reply.status);
    }
    const exchange = await candidate.exchangeCodeForSession(reply.code, data.flowId ? { flowId: data.flowId } : undefined);
    if (exchange.error) throw exchange.error;
    const member = exchange.data.session;
    if (!member || member.user.is_anonymous) throw authFailure("oauth_failed");
    if (signup) return completeGuestSignup(signup, member, "social", signup.signal);
    return member;
  }

  return {
    auth, guests, openSession, createCandidate, createLinkCandidate, completeGuestSignup,
    resumeGuestSignup, clearWithdrawnSignup,
    get signupConsentMember() { return signupConsentMember; },
    get signupLoginRequired() { return Boolean(signupAwaitingLogin); },
    get passwordSetupUserId() { return passwordSetupUserId; },
    acceptSession, signInWithProvider, origin, project: config.url,
  };
}

export type Account = ReturnType<typeof createAccount>;
