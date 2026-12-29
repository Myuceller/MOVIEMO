import { authenticateMember, verifyMergeSource } from "@/server/auth/authenticate";
import { mergeIntoMember } from "@/server/auth/merge-account";
import { ApiError, errorResponse } from "@/server/http/errors";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    // 기록만 이전하는 구버전 동의로 친구·그룹까지 옮기지 않는다.
    if (request.headers.get("x-merge-scope") !== "account") {
      throw new ApiError(400, "MERGE_SCOPE_REQUIRED", "기록과 친구·그룹을 함께 합칠지 확인해 주세요.");
    }
    const [source, target] = await Promise.all([verifyMergeSource(request), authenticateMember(request)]);
    await mergeIntoMember(source, target);
    return Response.json({ merged: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
