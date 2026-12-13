import { authenticate } from "@/server/auth/authenticate";
import { readJsonBody } from "@/server/archive/schema";
import { tierListContentSchema } from "@/server/tier-lists/schema";
import { createTierListRepository } from "@/server/tier-lists/repository";
import { errorResponse } from "@/server/http/errors";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
export async function GET(request: Request) {
  try {
    const user = await authenticate(request);
    return Response.json(await createTierListRepository().mine(user.id), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const user = await authenticate(request);
    const content = await readJsonBody(request, tierListContentSchema, 2_000_000);
    return Response.json(await createTierListRepository().create(user.id, content), {
      status: 201,
      headers,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
