import { errorResponse } from "@/server/http/errors";
import { discovery, getViewerId, headers } from "./_shared";

export async function GET(request: Request) {
  try {
    const viewerId = await getViewerId(request);
    return Response.json(await discovery.overview(viewerId), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
