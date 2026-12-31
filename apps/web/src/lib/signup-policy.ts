import { signupDocuments } from "@moviemo/domain/signup-documents";
import type { User } from "@supabase/supabase-js";

export const signupPolicy = {
  ...signupDocuments,
  startsAt: "2026-12-22T11:40:00Z",
} as const;

// 이전 가입 시점에 서버에 저장한 문서 조합만 인정한다. 신규 제출은 현재 버전만 받는다.
const priorPolicies = [
  { termsVersion: "2026-12-29.1", privacyVersion: "2026-12-29.1" },
  { termsVersion: "2026-12-25.1", privacyVersion: "2026-12-25.1" },
  { termsVersion: "2026-12-23.1", privacyVersion: "2026-12-23.2" },
  { termsVersion: "2026-12-22-draft.1", privacyVersion: "2026-12-22-draft.1" },
  { termsVersion: "2026-12-22-draft.1", privacyVersion: "2026-12-23.1" },
];

export const signupConsentKey = "moviemo_signup_consent";

export interface SignupConsent {
  termsVersion: string;
  privacyVersion: string;
  termsAccepted: boolean;
  privacyAcknowledged: boolean;
  ageConfirmed: boolean;
}

function isSignupConsentForVersion(
  value: unknown,
  policy: Pick<SignupConsent, "termsVersion" | "privacyVersion">,
): value is SignupConsent {
  if (!value || typeof value !== "object") return false;
  const consent = value as Partial<SignupConsent>;
  return consent.termsVersion === policy.termsVersion
    && consent.privacyVersion === policy.privacyVersion
    && consent.termsAccepted === true
    && consent.privacyAcknowledged === true
    && consent.ageConfirmed === true;
}

export function isCurrentSignupConsent(value: unknown): value is SignupConsent {
  return isSignupConsentForVersion(value, signupPolicy);
}

export function needsSignupConsent(user: Pick<User, "created_at" | "app_metadata">) {
  if (Date.parse(user.created_at) < Date.parse(signupPolicy.startsAt)) return false;
  const receipt = user.app_metadata?.[signupConsentKey];
  if (!isCurrentSignupConsent(receipt) && !priorPolicies.some(policy => isSignupConsentForVersion(receipt, policy))) {
    return true;
  }
  return !("acceptedAt" in receipt)
    || typeof receipt.acceptedAt !== "string"
    || !Number.isFinite(Date.parse(receipt.acceptedAt));
}
