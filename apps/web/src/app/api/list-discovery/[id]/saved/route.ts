import { z } from "zod";
import { readJsonBody } from "@/server/archive/schema";
import { verifyMemberOrGuest } from "@/server/auth/authenticate";
import { errorResponse } from "@/server/http/errors";
import { discovery, headers, type ListContext } from "../../_shared";

const bookmarkSchema = z.object({ saved: z.boolean() }).strict();

export async function PUT(request: Request, context: ListContext) {
  try {
    const viewer = await verifyMemberOrGuest(request);
    const { id } = await context.params;
    const { saved } = await readJsonBody(request, bookmarkSchema, 1024);
    await discovery.setSaved(viewer.id, id, saved);
    return Response.json({ saved }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
