import { readCreationRequest } from "@/server/film-lists/creation";
import { requireShareableList } from "@/server/moderation/content-filter";
import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { readJsonBody } from "@/server/archive/schema";
import { filmListContentSchema } from "@/server/film-lists/schema";
import { createListRepository } from "@/server/film-lists/repository";
import { ApiError, errorResponse } from "@/server/http/errors";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
export async function GET(request: Request) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const repository = createListRepository();
    switch (new URL(request.url).searchParams.get("view")) {
      case "choices":
        return Response.json(await repository.mineChoices(user.id), { headers });
      case "summary":
        return Response.json(await repository.mineSummaries(user.id), { headers });
      case null:
        return Response.json(await repository.mine(user.id), { headers });
      default:
        throw new ApiError(400, "INVALID_LIST_VIEW", "리스트 조회 형식을 확인해 주세요.");
    }
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const content = await readJsonBody(request, filmListContentSchema, 2_000_000);
    requireShareableList(content);
    const creation = readCreationRequest(request, content);
    return Response.json(await createListRepository().create(user.id, content, creation), {
      status: 201,
      headers,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
