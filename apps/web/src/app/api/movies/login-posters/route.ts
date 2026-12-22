import { errorResponse } from "@/server/http/errors";
import { getLoginPosters } from "@/server/movies/login-posters";

export async function GET(): Promise<Response> {
  try {
    const response = await getLoginPosters();
    const cacheControl = response.posters.length > 0 ? "public, s-maxage=300" : "no-store";
    return Response.json(response, { headers: { "Cache-Control": cacheControl } });
  } catch (error) {
    return errorResponse(error);
  }
}
