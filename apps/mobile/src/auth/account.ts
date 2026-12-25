import { AuthClient, type Session, type SupportedStorage } from "@supabase/supabase-js";
import { createGuestSessionManager } from "@moviemo/api-client/guest-session";
import { requireBackupMember } from "./consent";
import { authFailure, type PublicConfig } from "./config";
import type { LoginRequest, LoginResult } from "../social-login";

type SocialProvider = "google" | "kakao";
type Tokens = Pick<Session, "access_token" | "refresh_token">;
type Storage = SupportedStorage & { requireAvailable: () => Promise<void> };

async function installSession(auth: InstanceType<typeof AuthClient>, tokens: Tokens) {
  const { data, error } = await auth.setSession({
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
  });
  if (error) throw error;
  if (!data.session) throw authFailure("account_changed");
  return data.session;
}

export function createAccount(origin: string, config: PublicConfig, storage: Storage, request = fetch) {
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

  // 게스트의 세션을 바꾸기 전 모든 로그인과 인증번호 교환은 메모리에서만 처리한다.
  function createCandidate() {
    return new AuthClient({ ...options, storageKey: storageKey + "-candidate", persistSession: false });
  }

  const guests = createGuestSessionManager({
    auth,
    storage,
    storageKey,
    requireStorage: storage.requireAvailable,
    request: (_, init) => request(origin + "/api/archive/merge", init),
    restoreTarget: async tokens => {
      const target = await installSession(createCandidate(), tokens);
      requireBackupMember(target);
      return target;
    },
  });

  async function restoreAccount(createAnonymous: boolean) {
    try {
      const session = await guests.open({ createAnonymous });
      return { session, pendingTransfer: undefined };
    } catch (error) {
      // 이전 대상의 토큰 만료·가입 동의 누락이 있어도 원래 게스트와 이전 잠금은 보존한다.
      const pendingTransfer = await guests.pendingTransfer();
      if (!pendingTransfer) throw error;
      return { session: null, pendingTransfer };
    }
  }

  async function acceptSession(member: Session, guestId?: string) {
    requireBackupMember(member);
    if (guestId) return guests.merge(guestId, member);
    const { data, error } = await auth.getSession();
    if (error) throw error;
    if (data.session) throw authFailure("account_changed");
    return installSession(auth, member);
  }

  async function signInWithProvider(
    provider: SocialProvider,
    state: string,
    openBrowser: (request: LoginRequest) => Promise<LoginResult>,
    linkGuestId?: string,
  ) {
    const candidate = createCandidate();
    if (linkGuestId) {
      if (provider !== "google") throw authFailure("account_changed");
      const guest = await guests.requireLinkableGuest(linkGuestId);
      const linked = await installSession(candidate, guest);
      if (!linked.user.is_anonymous || linked.user.id !== linkGuestId) throw authFailure("account_changed");
    }

    const credentials = {
      provider,
      options: {
        redirectTo: origin + "/auth/callback#app_state=" + state,
        queryParams: provider === "kakao" ? { scope: "profile_nickname,profile_image" } : undefined,
        skipBrowserRedirect: true,
      },
    };
    const { data, error } = linkGuestId
      ? await candidate.linkIdentity(credentials)
      : await candidate.signInWithOAuth(credentials);
    if (error) throw error;
    if (!data.url) throw authFailure("oauth_failed");

    const reply = await openBrowser({ state, url: data.url, linkProvider: linkGuestId ? provider : undefined });
    if (reply.state !== state) throw authFailure("oauth_failed");
    if (reply.status !== "success") {
      if (linkGuestId && reply.status === "error") throw authFailure("link_failed");
      throw authFailure(reply.status);
    }
    const exchange = await candidate.exchangeCodeForSession(reply.code, data.flowId ? { flowId: data.flowId } : undefined);
    if (exchange.error) throw exchange.error;
    const member = exchange.data.session;
    if (!member || member.user.is_anonymous) throw authFailure("oauth_failed");
    if (linkGuestId) return guests.acceptLinkedSession(linkGuestId, member);
    return member;
  }

  return { auth, guests, restoreAccount, createCandidate, acceptSession, signInWithProvider, origin, project: config.url };
}

export type Account = ReturnType<typeof createAccount>;
