import { normalizeSignupCode, signupCodeLength } from "@moviemo/domain/signup-code";
import type { Session } from "@supabase/supabase-js";
import type { Account } from "./account";
import type { Agreements } from "./membership";
import { authFailure } from "./config";
import { createMobileAuthRedirect, readCallbackCode } from "../social-login";

export type EmailClient = ReturnType<Account["createCandidate"]>;
export interface EmailChallenge {
  state: string;
  email: string;
  purpose: "signup" | "recovery";
  client: EmailClient;
  agreements?: Agreements;
  guestId?: string;
}

function requireLinkedEmail(challenge: EmailChallenge, member: Session) {
  if (!challenge.guestId || member.user.id !== challenge.guestId || member.user.is_anonymous !== false ||
      member.user.email?.toLowerCase() !== challenge.email.toLowerCase()) {
    throw authFailure("account_changed");
  }
}

export async function requestGuestEmailLink(challenge: EmailChallenge, origin: string) {
  const { client, email, guestId, state } = challenge;
  if (!guestId || challenge.purpose !== "signup") throw authFailure("account_changed");
  const emailRedirectTo = createMobileAuthRedirect(origin, state).href;
  // 게스트는 새 사용자를 생성하지 않는다. 이메일을 인증한 뒤에만 비밀번호를 설정할 수 있다.
  const { data, error } = await client.updateUser({ email }, { emailRedirectTo });
  if (error) throw error;
  if (data.user.id !== guestId) throw authFailure("account_changed");
  if (data.user.is_anonymous) return null;

  // 메일 확인을 꺼 둔 프로젝트에서는 같은 세션의 익명 토큰을 즉시 갱신한다.
  const refreshed = await client.refreshSession();
  if (refreshed.error) throw refreshed.error;
  const member = refreshed.data.session;
  if (!member) throw authFailure("account_changed");
  requireLinkedEmail(challenge, member);
  return member;
}

export async function acceptGuestEmailLink(
  account: Account, challenge: EmailChallenge, member: Session, signal: AbortSignal,
) {
  requireLinkedEmail(challenge, member);
  if (!challenge.agreements) throw authFailure("CONSENT_REQUIRED");
  const signup = { guestId: member.user.id, agreements: challenge.agreements };
  return account.completeGuestSignup(signup, member, "email", signal);
}

export function validateEmail(email: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw authFailure("invalid_email");
}

export function validatePassword(password: string, repeat: string) {
  if (password.length < 8 || password.length > 128 || password !== repeat) throw authFailure("invalid_password");
}

export async function requireNickname(origin: string, nickname: string) {
  if (!nickname.trim()) throw authFailure("nickname_required");
  const query = new URLSearchParams({ name: nickname.trim() });
  const response = await fetch(origin + "/api/public/nickname?" + query, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw authFailure("nickname_check");
  const body = await response.json();
  if (body.available !== true) throw authFailure("nickname_taken");
}

export async function confirmEmailLink(challenge: EmailChallenge, url: string) {
  const code = readCallbackCode(url, challenge.state);
  if (!code) return null;
  const { data, error } = await challenge.client.exchangeCodeForSession(code);
  if (error) throw error;
  if (challenge.purpose === "recovery" && (!("redirectType" in data) || data.redirectType !== "recovery")) {
    throw authFailure("otp_expired");
  }
  return data.session;
}

export function validSignupCode(input: string) {
  const code = normalizeSignupCode(input);
  return code.length === signupCodeLength && /^\d+$/.test(code);
}

export async function verifyEmailCode(challenge: EmailChallenge, input: string) {
  const signup = challenge.purpose === "signup";
  if (signup && !validSignupCode(input)) throw authFailure("invalid_signup_code");
  const verificationType = signup ? "email" : "recovery";
  const { data, error } = await challenge.client.verifyOtp({
    email: challenge.email,
    type: challenge.guestId ? "email_change" : verificationType,
    token: signup ? normalizeSignupCode(input) : input.trim(),
  });
  if (error) throw error;
  if (!data.session) throw authFailure("otp_expired");
  return data.session;
}

export async function resendEmailChallenge(
  challenge: EmailChallenge,
  origin: string,
  state: string,
  availableAtMs: number,
) {
  if (Date.now() < availableAtMs) return;
  const redirectTo = createMobileAuthRedirect(origin, state).href;
  const { client, email, purpose } = challenge;
  const result = purpose === "signup"
    ? await client.resend({
      type: challenge.guestId ? "email_change" : "signup",
      email,
      options: { emailRedirectTo: redirectTo },
    })
    : await client.resetPasswordForEmail(email, { redirectTo });
  if (result.error) throw result.error;
  return { ...challenge, state };
}
