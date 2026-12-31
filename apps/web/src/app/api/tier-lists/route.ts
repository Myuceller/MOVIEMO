import { readCreationRequest } from "@/server/film-lists/creation";
import { requireShareableList } from "@/server/moderation/content-filter";
import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { readJsonBody } from "@/server/archive/schema";
import { tierListContentSchema } from "@/server/tier-lists/schema";
import { createTierListRepository } from "@/server/tier-lists/repository";
import { errorResponse } from "@/server/http/errors";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
export async function GET(request: Request) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const repository = createTierListRepository();
    const wantsSummary = new URL(request.url).searchParams.get("summary") === "1";
    const lists = wantsSummary
      ? await repository.listOwnSummaries(user.id)
      : await repository.mine(user.id);
    return Response.json(lists, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const content = await readJsonBody(request, tierListContentSchema, 2_000_000);
    requireShareableList(content);
    const creation = readCreationRequest(request, content);
    return Response.json(await createTierListRepository().create(user.id, content, creation), {
      status: 201,
      headers,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
