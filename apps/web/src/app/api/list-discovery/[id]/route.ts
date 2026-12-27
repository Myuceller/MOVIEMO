import { errorResponse } from "@/server/http/errors";
import { discovery, getViewerId, headers, type ListContext } from "../_shared";

export async function GET(request: Request, context: ListContext) {
  try {
    const viewerId = await getViewerId(request);
    const { id } = await context.params;
    return Response.json(await discovery.detail(viewerId, id), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
