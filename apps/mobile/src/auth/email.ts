import { normalizeSignupCode, signupCodeLength } from "@moviemo/domain/signup-code";
import type { SignupConsent } from "@moviemo/domain/signup-policy";
import type { Account } from "./account";
import { authFailure } from "./config";
import { readCallbackCode } from "../social-login";

export type EmailClient = ReturnType<Account["createCandidate"]>;
export interface EmailChallenge {
  state: string;
  email: string;
  purpose: "signup" | "recovery";
  client: EmailClient;
  consent?: SignupConsent;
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
  const { data, error } = await challenge.client.verifyOtp({
    email: challenge.email,
    type: signup ? "email" : "recovery",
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
  const redirectTo = origin + "/auth/callback#app_state=" + state;
  const { client, email, purpose } = challenge;
  const result = purpose === "signup"
    ? await client.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } })
    : await client.resetPasswordForEmail(email, { redirectTo });
  if (result.error) throw result.error;
  return { ...challenge, state };
}
