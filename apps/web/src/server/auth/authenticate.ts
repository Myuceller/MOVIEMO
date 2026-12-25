import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getSupabaseAuth } from "@/server/supabase/auth";
import { ApiError } from "@/server/http/errors";
import { needsSignupConsent } from "@/lib/signup-policy";

type AuthVerifier = Pick<SupabaseClient["auth"], "getUser">;
export function createAuthenticator(
  getAuth: () => AuthVerifier = getSupabaseAuth,
  options: { allowAnonymous?: boolean } = {},
) {
  return async function authenticate(request: Request): Promise<User> {
    const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token || token.length > 8192) throw new ApiError(401, "AUTH_REQUIRED", "로그인이 필요합니다.");
    try {
      // Auth server validates the token; unverified client IDs/claims are never trusted.
      const { data, error } = await getAuth().getUser(token);
      if (error) {
        if (["bad_jwt", "session_not_found", "session_expired", "user_not_found", "user_banned"].includes(error.code ?? "") || error.status === 401 || error.status === 403) {
          throw new ApiError(401, "INVALID_SESSION", "로그인이 만료되었습니다. 다시 로그인해 주세요.");
        }
        throw error;
      }
      if (!data.user?.id || data.user.deleted_at || (!options.allowAnonymous && data.user.is_anonymous)) {
        throw new ApiError(401, "INVALID_SESSION", "다시 로그인해 주세요.");
      }
      return data.user;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "AUTH_UNAVAILABLE", "로그인을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    }
  };
}

// 가입 완료와 본인 탈퇴는 가입 동의 전에도 가능하다. 일반 회원 API는 동의 기록을 확인한다.
export const verifySession = createAuthenticator();

export function requireSignupConsent(user: User) {
  if (needsSignupConsent(user)) {
    throw new ApiError(403, "SIGNUP_CONSENT_REQUIRED", "가입 동의를 완료해 주세요.");
  }
  return user;
}

export async function authenticate(request: Request) {
  return requireSignupConsent(await verifySession(request));
}

// 개인 기록은 검증된 익명 세션에만 가입 동의 예외를 둔다. 회원은 웹·앱에 같은 규칙을 적용한다.
const verifyArchiveSession = createAuthenticator(getSupabaseAuth, { allowAnonymous: true });

export function requireArchiveAccess(user: User) {
  return user.is_anonymous ? user : requireSignupConsent(user);
}

export async function authenticateArchive(request: Request) {
  return requireArchiveAccess(await verifyArchiveSession(request));
}
