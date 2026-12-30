import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { createListRepository } from "@/server/film-lists/repository";
import { filmListIdSchema, filmListPosterPageSchema } from "@/server/film-lists/schema";
import { ApiError, errorResponse } from "@/server/http/errors";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const listId = filmListIdSchema.safeParse((await context.params).id);
    if (!listId.success) throw new ApiError(404, "LIST_NOT_FOUND", "리스트를 찾을 수 없어요.");

    const params = new URL(request.url).searchParams;
    const page = filmListPosterPageSchema.safeParse({
      offset: params.get("offset"),
      revision: params.get("revision"),
    });
    if (!page.success) {
      throw new ApiError(400, "INVALID_LIST_PAGE", "포스터 위치와 리스트 버전을 확인해 주세요.");
    }

    const posters = await createListRepository().readOwnerPosters(user.id, listId.data, page.data);
    return Response.json(posters, { headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
  } catch (error) {
    return errorResponse(error);
  }
}
