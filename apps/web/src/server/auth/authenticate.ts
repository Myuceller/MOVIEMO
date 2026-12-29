import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getSupabaseAuth } from "@/server/supabase/auth";
import { ApiError } from "@/server/http/errors";
import { needsSignupConsent } from "@/lib/signup-policy";
import { requireCanContribute } from "@/server/moderation/restrictions";
import { requireActiveGuest } from "./guest-profile";

type AuthVerifier = Pick<SupabaseClient["auth"], "getUser">;
export function createAuthenticator(
  getAuth: () => AuthVerifier = getSupabaseAuth,
  { allowAnonymous = false, header = "authorization" } = {},
) {
  return async function authenticate(request: Request): Promise<User> {
    const token = request.headers.get(header)?.match(/^Bearer ([^\s]+)$/i)?.[1];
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
      if (!data.user?.id || data.user.deleted_at || (!allowAnonymous && data.user.is_anonymous)) {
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
const verifyAccountSession = createAuthenticator(getSupabaseAuth, { allowAnonymous: true });
export const verifyMergeSource = createAuthenticator(getSupabaseAuth, {
  allowAnonymous: true,
  header: "x-anonymous-authorization",
});

export function requireSignupConsent(user: User) {
  if (needsSignupConsent(user)) {
    throw new ApiError(403, "SIGNUP_CONSENT_REQUIRED", "가입 동의를 완료해 주세요.");
  }
  return user;
}

// 회원 전용 API는 기존 가입 동의와 익명 세션 거부를 그대로 적용한다.
export async function authenticateMember(request: Request) {
  return requireSignupConsent(await verifySession(request));
}

// 신고·차단은 작성 제한 중에도 이용할 수 있다. 익명 사용자는 가입 시점에 동의를 받는다.
export async function verifyMemberOrGuest(request: Request) {
  const user = await verifyAccountSession(request);
  if (!user.is_anonymous) return requireSignupConsent(user);
  await requireActiveGuest(user.id);
  return user;
}

export async function authenticateMemberOrGuest(request: Request) {
  return checkContribution(request, await verifyMemberOrGuest(request));
}

export async function authenticate(request: Request) {
  return checkContribution(request, await authenticateMember(request));
}

async function checkContribution(request: Request, user: User) {
  if (["PUT", "PATCH", "POST"].includes(request.method)) {
    await requireCanContribute(user.id);
  }
  return user;
}
