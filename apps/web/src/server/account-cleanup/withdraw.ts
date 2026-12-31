import "server-only";
import { MOBILE_APP_ID } from "@moviemo/types";
import { z } from "zod";
import { createAuthenticator, verifySession } from "@/server/auth/authenticate";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";
import { ApiError, errorResponse } from "@/server/http/errors";
import { getSupabaseAdmin } from "@/server/supabase/storage";
import { unlinkAppleAccount } from "./apple";
import { requireDeletedAuthUser } from "./auth";
import { deleteAccountData } from "./database";
import { unlinkKakaoAccount } from "./kakao";
import { beginAccountCleanup, finishAccountCleanup, requireRecentSession } from "./pending";
import { deleteAccountAvatars, previewAccountAvatars } from "./storage";

const verifyGuestDeletion = createAuthenticator(undefined, { allowAnonymous: true });
const confirmationSchema = z.strictObject({
  expectedUserId: z.uuid(),
  confirmation: z.enum(["회원 탈퇴", "게스트 삭제"]),
  appleBundleId: z.literal(MOBILE_APP_ID).optional(),
  appleAuthorizationCode: z.string().max(4096).regex(/^\S+$/).optional(),
});
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

// verifySession이 Supabase에서 검증한 바로 그 토큰의 세션을 DB에서 대조한다.
function readVerifiedSessionId(request: Request) {
  const payload = request.headers.get("authorization")?.split(".")[1];
  if (payload) {
    try {
      const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      const session = z.object({ session_id: z.uuid() }).safeParse(claims);
      if (session.success) return session.data.session_id;
    } catch {
      // 세션을 특정할 수 없는 토큰으로 탈퇴를 진행하지 않는다.
    }
  }
  throw new ApiError(403, "REAUTHENTICATION_REQUIRED", "탈퇴하려면 다시 로그인해 주세요.");
}

async function deleteAuthAccount(userId: string) {
  const admin = getSupabaseAdmin().auth.admin;
  // 네트워크가 끊겨도 서버에서 삭제했을 수 있다. 별도 조회로 삭제 여부를 판정한다.
  await admin.deleteUser(userId).catch(() => undefined);
  try {
    await requireDeletedAuthUser(admin, userId);
  } catch {
    throw new ApiError(503, "DELETION_UNCERTAIN", "탈퇴 결과를 확인하지 못했어요. 문의와 신고에서 처리 상태를 확인해 주세요.");
  }
}

export function createWithdrawalHandler(getPool: () => DatabasePool = getDatabasePool) {
  return async function withdraw(request: Request) {
    try {
      const guestDeletion = request.headers.get("x-account-type") === "guest";
      const user = guestDeletion ? await verifyGuestDeletion(request) : await verifySession(request);
      if (guestDeletion && user.is_anonymous !== true) {
        throw new ApiError(409, "ACCOUNT_CHANGED", "이미 연결된 계정이에요. 계정 상태를 확인해 주세요.");
      }
      const confirmation = confirmationSchema.safeParse(await request.json().catch(() => null));
      if (!confirmation.success) {
        if (confirmation.error.issues.some(issue => issue.path[0] === "appleAuthorizationCode")) {
          throw new ApiError(400, "APPLE_AUTHORIZATION_INVALID", "Apple 인증 코드를 확인할 수 없어요. 다시 인증해 주세요.");
        }
        throw new ApiError(400, "CONFIRMATION_REQUIRED", "회원 탈퇴 확인 문구를 입력해 주세요.");
      }
      const expectedPhrase = guestDeletion ? "게스트 삭제" : "회원 탈퇴";
      const hasAppleCredentials = confirmation.data.appleAuthorizationCode || confirmation.data.appleBundleId;
      if (confirmation.data.confirmation !== expectedPhrase || (guestDeletion && hasAppleCredentials)) {
        throw new ApiError(400, "CONFIRMATION_REQUIRED", "계정 삭제 확인 문구를 확인해 주세요.");
      }
      if (confirmation.data.expectedUserId !== user.id) {
        throw new ApiError(409, "ACCOUNT_CHANGED", "로그인한 계정이 바뀌었어요. 다시 확인해 주세요.");
      }

      const pool = getPool();
      const sessionId = readVerifiedSessionId(request);
      if (!guestDeletion) await requireRecentSession(pool, user.id, sessionId);
      await previewAccountAvatars(user.id, pool);
      await beginAccountCleanup(pool, user.id, guestDeletion ? sessionId : undefined);
      try {
        // 웹과 구버전 앱은 새 Apple 인증 코드를 발급할 수 없어 기존 탈퇴 절차를 유지한다.
        if (confirmation.data.appleAuthorizationCode) {
          await unlinkAppleAccount(user, confirmation.data.appleAuthorizationCode, confirmation.data.appleBundleId);
        }
        if (!guestDeletion) await unlinkKakaoAccount(user);
      } catch (error) {
        await finishAccountCleanup(pool, user.id);
        throw error;
      }

      await deleteAuthAccount(user.id);
      try {
        await deleteAccountData(pool, user.id);
        await deleteAccountAvatars(user.id, pool);
        await finishAccountCleanup(pool, user.id);
      } catch {
        // 인증 계정이 없어서 다시 로그인할 수 없다. 미완료 건은 운영자 CLI에서 복구한다.
        return Response.json({ status: "cleanup_pending" }, { status: 202, headers });
      }
      return new Response(null, { status: 204, headers });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
