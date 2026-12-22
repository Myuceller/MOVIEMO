import "server-only";
import type { User } from "@supabase/supabase-js";
import {
  isCurrentSignupConsent,
  needsSignupConsent,
  signupConsentKey,
  signupPolicy,
} from "@/lib/signup-policy";
import { ApiError, errorResponse } from "@/server/http/errors";
import { getSupabaseAdmin } from "@/server/supabase/storage";
import { verifySession } from "./authenticate";

async function recordConsent(userId: string) {
  const { data, error } = await getSupabaseAdmin().auth.admin.updateUserById(userId, {
    app_metadata: {
      [signupConsentKey]: {
        termsVersion: signupPolicy.termsVersion,
        privacyVersion: signupPolicy.privacyVersion,
        termsAccepted: true,
        privacyAcknowledged: true,
        ageConfirmed: true,
        acceptedAt: new Date().toISOString(),
      },
    },
  });
  if (error || data.user?.id !== userId || needsSignupConsent(data.user)) {
    throw new ApiError(503, "CONSENT_SAVE_FAILED", "가입 동의 내역을 저장하지 못했어요.");
  }
}

export function createSignupConsentHandler(
  verify: (request: Request) => Promise<User> = verifySession,
  save: (userId: string) => Promise<void> = recordConsent,
) {
  return async function acceptSignupConsent(request: Request) {
    try {
      const user = await verify(request);
      const consent: unknown = await request.json().catch(() => null);
      if (!isCurrentSignupConsent(consent)) {
        throw new ApiError(400, "CONSENT_REQUIRED", "현재 버전의 필수 항목을 확인해 주세요.");
      }
      if (needsSignupConsent(user)) await save(user.id);
      return new Response(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
