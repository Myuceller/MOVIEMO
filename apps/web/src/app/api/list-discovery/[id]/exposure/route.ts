import { z } from "zod";
import { readJsonBody } from "@/server/archive/schema";
import { verifyMemberOrGuest } from "@/server/auth/authenticate";
import { errorResponse } from "@/server/http/errors";
import { requireCanContribute } from "@/server/moderation/restrictions";
import { discovery, headers, type ListContext } from "../../_shared";

const exposureSchema = z.object({
  listed: z.boolean(),
  revision: z.number().int().nonnegative().max(2147483647),
}).strict();

export async function GET(request: Request, context: ListContext) {
  try {
    const owner = await verifyMemberOrGuest(request);
    const { id } = await context.params;
    const listed = await discovery.exposure(owner.id, id);
    return Response.json({ listed }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request, context: ListContext) {
  try {
    const owner = await verifyMemberOrGuest(request);
    const { id } = await context.params;
    const { listed, revision } = await readJsonBody(request, exposureSchema, 1024);
    // 작성 제한 중에도 이미 소개한 목록의 노출을 취소할 수 있다.
    if (listed) await requireCanContribute(owner.id);
    await discovery.setExposure(owner.id, id, listed, revision);
    return Response.json({ listed }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
