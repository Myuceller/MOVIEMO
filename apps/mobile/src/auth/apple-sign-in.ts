import type { AppleAuthenticationCredential } from "expo-apple-authentication";
import type { Account, GuestSignup } from "./account";
import { authFailure } from "./config";
import { failureCode } from "./recovery";

type AppleCredential = Pick<AppleAuthenticationCredential, "state" | "user" | "identityToken" | "authorizationCode">;

export interface AppleSignInClient {
  randomValue(): string;
  hashNonce(nonce: string): Promise<string>;
  authorize(options: { state: string; nonce: string; requestEmail: boolean }): Promise<AppleCredential>;
}

async function requestCredential(client: AppleSignInClient, requestEmail: boolean, signal?: AbortSignal) {
  const state = client.randomValue();
  const rawNonce = client.randomValue();
  // Apple은 해시를 ID 토큰에 싣고 Supabase는 원본으로 그 값을 검증한다.
  const nonce = await client.hashNonce(rawNonce);
  if (signal?.aborted) return null;
  try {
    const credential = await client.authorize({ state, nonce, requestEmail });
    if (signal?.aborted) return null;
    if (credential.state !== state || !credential.user) throw authFailure("apple_sign_in_failed");
    return { credential, rawNonce };
  } catch (error) {
    if (failureCode(error) === "ERR_REQUEST_CANCELED") return null;
    throw authFailure("apple_sign_in_failed");
  }
}

export async function signInWithApple(
  account: Account, client: AppleSignInClient, signal: AbortSignal, signup?: GuestSignup,
) {
  const candidate = signup ? await account.createLinkCandidate(signup) : account.createCandidate();
  const result = await requestCredential(client, true, signal);
  if (!result || signal.aborted) return null;
  const token = result.credential.identityToken;
  if (!token) throw authFailure("apple_sign_in_failed");

  const credentials = { provider: "apple", token, nonce: result.rawNonce };
  const { data, error } = signup
    ? await candidate.linkIdentity(credentials)
    : await candidate.signInWithIdToken(credentials);
  if (signal.aborted) return null;
  if (error?.code === "provider_disabled" || error?.code === "oauth_provider_not_supported") {
    throw authFailure("apple_not_configured");
  }
  if (signup && error) throw error;
  const member = data.session;
  if (error || !member?.user.id || member.user.is_anonymous) throw authFailure("apple_sign_in_failed");
  if (signup) return account.completeGuestSignup(signup, member, "social", signal);
  return member;
}

export async function requestAppleUnlinkCode(client: AppleSignInClient, appleUserId: string) {
  // 로그인 때 발급된 단기 코드를 저장하지 않고 탈퇴 직전에 다시 요청한다.
  const result = await requestCredential(client, false);
  if (!result) return null;
  const { user, authorizationCode } = result.credential;
  if (user !== appleUserId) throw authFailure("apple_account_mismatch");
  if (!authorizationCode) throw authFailure("apple_sign_in_failed");
  return authorizationCode;
}
