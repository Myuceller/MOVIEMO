import { requireShareableList } from "@/server/moderation/content-filter";
import { authenticateMemberOrGuest, verifyMemberOrGuest } from "@/server/auth/authenticate";
import { readJsonBody } from "@/server/archive/schema";
import {
  tierListIdSchema,
  tierListWriteSchema,
  tierListDeleteSchema,
} from "@/server/tier-lists/schema";
import { createTierListRepository } from "@/server/tier-lists/repository";
import { ApiError, errorResponse } from "@/server/http/errors";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
async function idOf(context: Context) {
  const result = tierListIdSchema.safeParse((await context.params).id);
  if (!result.success) {
    throw new ApiError(404, "TIER_LIST_NOT_FOUND", "티어리스트를 찾을 수 없어요.");
  }
  return result.data;
}
export async function GET(request: Request, context: Context) {
  try {
    const id = await idOf(context);
    const user = request.headers.has("authorization") ? await verifyMemberOrGuest(request) : null;
    return Response.json(await createTierListRepository().read(id, user?.id ?? null), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PUT(request: Request, context: Context) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const id = await idOf(context);
    const body = await readJsonBody(request, tierListWriteSchema, 2_000_000);
    requireShareableList(body.content);
    return Response.json(
      await createTierListRepository().update(user.id, id, body.content, body.revision),
      { headers },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const id = await idOf(context);
    const body = await readJsonBody(request, tierListDeleteSchema, 1024);
    await createTierListRepository().remove(user.id, id, body.revision);
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
