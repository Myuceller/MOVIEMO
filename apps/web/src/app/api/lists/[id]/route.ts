import { requireShareableList } from "@/server/moderation/content-filter";
import { authenticateMemberOrGuest, verifyMemberOrGuest } from "@/server/auth/authenticate";
import { readJsonBody } from "@/server/archive/schema";
import {
  filmListIdSchema,
  filmListWriteSchema,
  filmListDeleteSchema,
} from "@/server/film-lists/schema";
import { createListRepository } from "@/server/film-lists/repository";
import { ApiError, errorResponse } from "@/server/http/errors";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
async function idOf(context: Context) {
  const result = filmListIdSchema.safeParse((await context.params).id);
  if (!result.success) {
    throw new ApiError(404, "LIST_NOT_FOUND", "리스트를 찾을 수 없어요.");
  }
  return result.data;
}
export async function GET(request: Request, context: Context) {
  try {
    const id = await idOf(context);
    const user = request.headers.has("authorization") ? await verifyMemberOrGuest(request) : null;
    return Response.json(await createListRepository().read(id, user?.id ?? null), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PUT(request: Request, context: Context) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const id = await idOf(context);
    const body = await readJsonBody(request, filmListWriteSchema, 2_000_000);
    requireShareableList(body.content);
    return Response.json(
      await createListRepository().update(user.id, id, body.content, body.revision),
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
    const body = await readJsonBody(request, filmListDeleteSchema, 1024);
    await createListRepository().remove(user.id, id, body.revision);
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
