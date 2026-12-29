import { z } from "zod";
import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { readPublicSocial } from "@/server/social/public-repository";
import { ApiError, errorResponse } from "@/server/http/errors";

const MAX_PAGE_WITHOUT_CURSOR = 1000;
const schema = z.object({
  profile: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  q: z.string().trim().max(60).refine(value => !value.includes("\0")).default(""),
  page: z.coerce.number().int().min(1).optional(),
  cursor: z.string().min(1).max(4096).optional(),
}).strict().refine(({ page, cursor }) => cursor !== undefined || (page ?? 1) <= MAX_PAGE_WITHOUT_CURSOR);

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    if ([...params.keys()].some(key => params.getAll(key).length > 1)) throw new ApiError(400, "INVALID_QUERY", "검색 조건을 확인해 주세요.");
    const parsed = schema.safeParse(Object.fromEntries(params));
    if (!parsed.success) throw new ApiError(400, "INVALID_QUERY", "검색 조건을 확인해 주세요.");
    // 공개 기록과 프로필 링크는 누구나 열 수 있지만 닉네임 검색은 회원만 이용한다.
    const needsViewer = Boolean(parsed.data.q) || request.headers.has("authorization");
    const viewer = needsViewer ? await authenticateMemberOrGuest(request) : null;
    return Response.json(await readPublicSocial(parsed.data, viewer?.id), {
      headers: { "Cache-Control": "private, no-store", Vary: "Authorization" },
    });
  } catch (error) { return errorResponse(error); }
}
