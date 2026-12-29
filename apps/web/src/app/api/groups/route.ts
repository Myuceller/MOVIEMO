import { z } from "zod";
import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { readJsonBody } from "@/server/archive/schema";
import { errorResponse, ApiError } from "@/server/http/errors";
import { requireShareableGroupAction } from "@/server/moderation/content-filter";
import { groupActionSchema } from "@/server/groups/schema";
import { createGroupRepository } from "@/server/groups/repository";
import { normalizeGroupPhoto } from "@/server/groups/photo";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
export async function GET(request: Request) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const params = new URL(request.url).searchParams;
    const groupId = params.get("id");
    const listId = params.get("list");
    const photoRequested = params.get("photo") === "1";
    if (
      (groupId && !z.uuid().safeParse(groupId).success) ||
      (listId && (!groupId || !z.uuid().safeParse(listId).success))
    ) {
      throw new ApiError(400, "INVALID_GROUP", "그룹 정보를 확인해 주세요.");
    }
    const groupRepository = createGroupRepository();
    if (!groupId) {
      return Response.json(await groupRepository.overview(user.id), { headers });
    }
    if (photoRequested) {
      const photo = await groupRepository.readPhoto(user.id, groupId);
      return new Response(new Uint8Array(photo), { headers: { ...headers, "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff" } });
    }
    if (listId) {
      return Response.json(await groupRepository.sharedList(user.id, groupId, listId), { headers });
    }
    return Response.json(await groupRepository.detail(user.id, groupId), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const user = await authenticateMemberOrGuest(request);
    const action = await readJsonBody(request, groupActionSchema, 4_250_000);
    requireShareableGroupAction(action);
    const encodedPhoto = action.action === "create" || action.action === "setPersonalPhoto" ? action.photoBase64 : undefined;
    const photo = encodedPhoto ? await normalizeGroupPhoto(encodedPhoto) : null;
    return Response.json(await createGroupRepository().applyAction(user.id, action, photo), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
