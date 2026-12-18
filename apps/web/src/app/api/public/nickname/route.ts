import { validateNickname } from "@/lib/profile-name";
import { ApiError, errorResponse } from "@/server/http/errors";
import { isNicknameAvailable } from "@/server/social/nickname-availability";

/** 회원가입 화면에서 로그인 전에 부르는 닉네임 중복 확인. */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const names = params.getAll("name");
    if (names.length !== 1 || [...params.keys()].some(key => key !== "name")) throw new ApiError(400, "INVALID_QUERY", "닉네임을 확인해 주세요.");
    const problem = validateNickname(names[0]);
    if (problem) throw new ApiError(400, "INVALID_NICKNAME", problem);
    return Response.json({ available: await isNicknameAvailable(names[0].trim()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
