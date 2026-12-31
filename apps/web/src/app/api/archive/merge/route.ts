import { authenticateMember, verifyMergeSource } from "@/server/auth/authenticate";
import { requireCompletedGuestMerge } from "@/server/auth/legacy-merge";
import { ApiError, errorResponse } from "@/server/http/errors";

export const runtime = "nodejs";

async function readLegacyMerge(request: Request) {
  try {
    if (request.headers.get("x-merge-scope") !== "account") {
      throw new ApiError(400, "MERGE_SCOPE_REQUIRED", "이전 요청의 범위를 확인할 수 없어요.");
    }
    const [guest, member] = await Promise.all([
      verifyMergeSource(request),
      authenticateMember(request),
    ]);
    await requireCompletedGuestMerge(guest, member);
    return Response.json({ merged: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = readLegacyMerge;
// 구버전의 재시도 역시 조회만 허용한다.
export const POST = readLegacyMerge;
