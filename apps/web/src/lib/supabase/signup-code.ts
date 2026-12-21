import type { SupabaseClient } from "@supabase/supabase-js";
import { authMessage } from "./auth-errors";

export const signupCodeLength = 6;
const resendDelayMs = 60_000;

export function createSignupCooldown(email: string, sentAtMs = Date.now()) {
  return { email: email.toLowerCase(), availableAtMs: sentAtMs + resendDelayMs };
}

export function normalizeSignupCode(input: string): string {
  return input.normalize("NFKC").replace(/[\s-]/g, "");
}

export function getResendSeconds(availableAtMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((availableAtMs - nowMs) / 1000));
}

type VerificationResult = { verified: true } | { verified: false; message: string };

export async function verifySignupCode(
  auth: Pick<SupabaseClient["auth"], "verifyOtp">,
  email: string,
  code: string,
): Promise<VerificationResult> {
  if (code.length !== signupCodeLength || !/^\d+$/.test(code)) {
    return { verified: false, message: "메일에 있는 숫자 6자리를 입력해 주세요." };
  }

  const { data, error } = await auth.verifyOtp({ email, token: code, type: "email" });
  if (error?.code === "otp_expired" || error?.code === "validation_failed") {
    return { verified: false, message: "번호가 틀렸거나 만료됐어요. 최근 메일을 확인해 주세요." };
  }
  if (error) return { verified: false, message: authMessage(error) };
  if (!data.session) return { verified: false, message: "로그인을 완료하지 못했어요. 다시 로그인해 주세요." };
  return { verified: true };
}
