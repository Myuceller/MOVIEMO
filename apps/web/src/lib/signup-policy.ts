import type { User } from "@supabase/supabase-js";

// 배포 전 시행 시각과 버전을 확정한다. 기존 회원에게 가입 당시의 동의를 소급하지 않는다.
export const signupPolicy = {
  termsVersion: "2026-12-22-draft.1",
  privacyVersion: "2026-12-22-draft.1",
  startsAt: "2026-12-22T11:40:00Z",
  draft: true,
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
