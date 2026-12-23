import type { User } from "@supabase/supabase-js";

// 이번 개정은 기존 처리 방식에 대한 안내를 보완한다. 종전 확인 기록은 서버에서만 인정한다.
const previousPrivacyVersion = "2026-12-22-draft.1";

export const signupPolicy = {
  termsVersion: "2026-12-22-draft.1",
  privacyVersion: "2026-12-23.1",
  startsAt: "2026-12-22T11:40:00Z",
} as const;

export const signupConsentKey = "moviemo_signup_consent";

export interface SignupConsent {
  termsVersion: string;
  privacyVersion: string;
  termsAccepted: boolean;
  privacyAcknowledged: boolean;
  ageConfirmed: boolean;
}

function isSignupConsentForVersion(value: unknown, privacyVersion: string): value is SignupConsent {
  if (!value || typeof value !== "object") return false;
  const consent = value as Partial<SignupConsent>;
  return consent.termsVersion === signupPolicy.termsVersion
    && consent.privacyVersion === privacyVersion
    && consent.termsAccepted === true
    && consent.privacyAcknowledged === true
    && consent.ageConfirmed === true;
}

export function isCurrentSignupConsent(value: unknown): value is SignupConsent {
  return isSignupConsentForVersion(value, signupPolicy.privacyVersion);
}

export function needsSignupConsent(user: Pick<User, "created_at" | "app_metadata">) {
  if (Date.parse(user.created_at) < Date.parse(signupPolicy.startsAt)) return false;
  const receipt = user.app_metadata?.[signupConsentKey];
  if (!isCurrentSignupConsent(receipt) && !isSignupConsentForVersion(receipt, previousPrivacyVersion)) {
    return true;
  }
  return !("acceptedAt" in receipt)
    || typeof receipt.acceptedAt !== "string"
    || !Number.isFinite(Date.parse(receipt.acceptedAt));
}
