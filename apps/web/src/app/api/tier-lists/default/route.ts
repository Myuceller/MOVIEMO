import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { readCreationRequest } from "@/server/film-lists/creation";
import { requireShareableList } from "@/server/moderation/content-filter";
import { readJsonBody } from "@/server/archive/schema";
import { createTierListRepository } from "@/server/tier-lists/repository";
import { tierListContentSchema } from "@/server/tier-lists/schema";
import { errorResponse } from "@/server/http/errors";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

/** Create the account's default tier list once, preserving any existing edits. */
export async function POST(request: Request) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const content = await readJsonBody(request, tierListContentSchema, 2_000_000);
    requireShareableList(content);
    const creation = readCreationRequest(request, content);
    return Response.json(await createTierListRepository().createDefault(user.id, content, creation), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
