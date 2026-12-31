import type { Session } from "@supabase/supabase-js";
import { MOBILE_LOGIN_TIMEOUT_MS } from "@moviemo/types";
import type { Account, GuestSignup, SocialProvider } from "./account";
import { authFailure } from "./config";
import { failureCode } from "./recovery";

export interface NativeSocialClient {
  randomValue(): string;
  hashNonce(nonce: string): Promise<string>;
  authorize(provider: SocialProvider, hashedNonce: string, signal: AbortSignal): Promise<string | null>;
}

async function requestIdToken(client: NativeSocialClient, provider: SocialProvider, signal: AbortSignal) {
  const nonce = client.randomValue();
  const hashedNonce = await client.hashNonce(nonce);
  if (signal.aborted) return null;

  const deadline = Date.now() + MOBILE_LOGIN_TIMEOUT_MS;
  const attempt = new AbortController();
  const cancel = () => attempt.abort();
  signal.addEventListener("abort", cancel);
  const timer = setTimeout(cancel, MOBILE_LOGIN_TIMEOUT_MS);
  const stopped = new Promise<null>(resolve => {
    attempt.signal.addEventListener("abort", () => resolve(null), { once: true });
  });
  try {
    const token = await Promise.race([client.authorize(provider, hashedNonce, attempt.signal), stopped]);
    if (signal.aborted) return null;
    if (attempt.signal.aborted || Date.now() >= deadline) throw authFailure("timeout");
    if (token === null) return null;
    if (!token) throw authFailure("oauth_failed");
    return { provider, token, nonce };
  } catch (error) {
    const code = failureCode(error);
    if (signal.aborted || ["SIGN_IN_CANCELLED", "Cancelled", "AccessDenied"].includes(code)) return null;
    if (["unsupported", "timeout", "social_unavailable"].includes(code)) throw authFailure(code);
    if (["PLAY_SERVICES_NOT_AVAILABLE", "DEVELOPER_ERROR"].includes(code)) throw authFailure("social_unavailable");
    throw authFailure("oauth_failed");
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

interface SocialLoginOptions {
  account: Account;
  provider: SocialProvider;
  client: NativeSocialClient;
  signal: AbortSignal;
  signup?: GuestSignup;
  confirmBrowserLogin(provider: SocialProvider): Promise<boolean>;
  openBrowser(): Promise<Session>;
}

export async function signInWithSocialProvider(options: SocialLoginOptions) {
  const { account, provider, client, signal, signup } = options;
  if (signal.aborted) return null;
  const candidate = signup ? await account.createLinkCandidate(signup) : account.createCandidate();
  if (signal.aborted) return null;

  let credentials;
  try {
    credentials = await requestIdToken(client, provider, signal);
  } catch (error) {
    if (signal.aborted) return null;
    if (failureCode(error) !== "social_unavailable") throw error;
    const approved = await options.confirmBrowserLogin(provider);
    if (!approved || signal.aborted) return null;
    return options.openBrowser();
  }
  if (!credentials || signal.aborted) return null;

  // 인증한 계정과 가입 동의를 확인하기 전에는 기기의 활성 세션을 바꾸지 않는다.
  const { data, error } = signup
    ? await candidate.linkIdentity(credentials)
    : await candidate.signInWithIdToken(credentials);
  if (signal.aborted && !signup) return null;
  if (error) throw error;
  const member = "session" in data ? data.session : null;
  if (!member?.user.id || member.user.is_anonymous) throw authFailure("oauth_failed");
  // 서버에서 이미 연결한 가입은 화면이 닫혔어도 동의 재개에 필요한 정보를 보관한다.
  if (signup) return account.completeGuestSignup(signup, member, "social", signal);
  return member;
}
