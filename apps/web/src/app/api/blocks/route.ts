import { z } from "zod";
import { readJsonBody } from "@/server/archive/schema";
import { verifyMemberOrGuest } from "@/server/auth/authenticate";
import { ApiError, errorResponse } from "@/server/http/errors";
import { blockMember, listBlockedMembers, unblockMember } from "@/server/social/blocks";

export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const blockSchema = z.strictObject({
  userId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
});

export async function GET(request: Request) {
  try {
    const actor = await verifyMemberOrGuest(request);
    const blocks = await listBlockedMembers(actor.id);
    return Response.json({ blocks }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

async function changeBlock(request: Request, action: "block" | "unblock") {
  try {
    const actor = await verifyMemberOrGuest(request);
    const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (mediaType !== "application/json") {
      throw new ApiError(415, "JSON_REQUIRED", "JSON 형식으로 요청해 주세요.");
    }
    const { userId } = await readJsonBody(request, blockSchema, 1024);
    if (actor.id === userId) {
      throw new ApiError(400, "SELF_BLOCK", "자기 자신은 차단할 수 없어요.");
    }
    if (action === "block") await blockMember(actor, userId);
    else await unblockMember(actor.id, userId);
    return new Response(null, { status: 204, headers });
  } catch (error) {
    return errorResponse(error);
  }
}

export function POST(request: Request) {
  return changeBlock(request, "block");
}

export function DELETE(request: Request) {
  return changeBlock(request, "unblock");
}
