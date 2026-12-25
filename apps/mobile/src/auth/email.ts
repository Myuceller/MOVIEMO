import type { Account } from "./account";
import type { Agreements } from "./membership";
import { authFailure } from "./config";
import { readCallbackCode } from "../social-login";

export type EmailClient = ReturnType<Account["createCandidate"]>;
export interface EmailChallenge {
  state: string;
  email: string;
  purpose: "signup" | "recovery";
  client: EmailClient;
  agreements?: Agreements;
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
