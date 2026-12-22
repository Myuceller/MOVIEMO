import type { User } from "@supabase/supabase-js";

// 서버에 저장된 동의 버전이다. 화면 표시만 바꿀 때는 버전과 최초 적용 시각을 유지한다.
export const signupPolicy = {
  termsVersion: "2026-12-22-draft.1",
  privacyVersion: "2026-12-22-draft.1",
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

export function isCurrentSignupConsent(value: unknown): value is SignupConsent {
  if (!value || typeof value !== "object") return false;
  const consent = value as Partial<SignupConsent>;
  return consent.termsVersion === signupPolicy.termsVersion
    && consent.privacyVersion === signupPolicy.privacyVersion
    && consent.termsAccepted === true
    && consent.privacyAcknowledged === true
    && consent.ageConfirmed === true;
}

export function needsSignupConsent(user: Pick<User, "created_at" | "app_metadata">) {
  if (Date.parse(user.created_at) < Date.parse(signupPolicy.startsAt)) return false;
  const receipt = user.app_metadata?.[signupConsentKey];
  return !isCurrentSignupConsent(receipt)
    || !("acceptedAt" in receipt)
    || typeof receipt.acceptedAt !== "string"
    || !Number.isFinite(Date.parse(receipt.acceptedAt));
}
