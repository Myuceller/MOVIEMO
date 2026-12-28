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
