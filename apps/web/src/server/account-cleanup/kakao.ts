import "server-only";
import type { User } from "@supabase/supabase-js";
import { ApiError } from "@/server/http/errors";

export async function unlinkKakaoAccount(user: User) {
  // Auth가 제공한 연결 정보만 사용한다. 사용자가 수정할 수 있는 user_metadata는 쓰지 않는다.
  const identities = user.identities?.filter(identity => identity.provider === "kakao") ?? [];
  const providers = user.app_metadata.providers;
  const usesKakao = user.app_metadata.provider === "kakao"
    || (Array.isArray(providers) && providers.includes("kakao"));
  if (!usesKakao && !identities.length) return;

  const adminKey = process.env.KAKAO_ADMIN_KEY?.trim();
  const identity = identities[0];
  if (!adminKey || identities.length !== 1 || identity.user_id !== user.id
    || !/^[1-9]\d*$/.test(identity.id) || !Number.isSafeInteger(Number(identity.id))) {
    throw new ApiError(503, "KAKAO_UNLINK_UNAVAILABLE", "카카오 연결을 확인할 수 없어요. 탈퇴는 문의와 신고에서 요청해 주세요.");
  }

  try {
    const response = await fetch("https://kapi.kakao.com/v1/user/unlink", {
      method: "POST",
      headers: { Authorization: `KakaoAK ${adminKey}` },
      body: new URLSearchParams({ target_id_type: "user_id", target_id: identity.id }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const result: unknown = await response.json();
    if (result && typeof result === "object") {
      if (response.ok && "id" in result && result.id === Number(identity.id)) return;
      // 사용자가 직접 연결을 끊었거나, 연결 해제 직후 중단된 요청을 다시 보냈다.
      if (response.status === 400 && "code" in result && result.code === -101) return;
    }
  } catch {
    // 외부 서비스 응답이나 인증 헤더를 노출하지 않는다.
  }
  throw new ApiError(503, "KAKAO_UNLINK_FAILED", "카카오 연결 해제를 확인하지 못해 탈퇴를 중단했어요. 잠시 후 다시 시도해 주세요.");
}
