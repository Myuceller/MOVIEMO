import { errorResponse } from "@/server/http/errors";
import { getRequestRegion } from "@/server/movies/region";
import { getMovies } from "@/server/movies/service";
import { parseMovieListParams } from "@/server/movies/validation";

export async function GET(request: Request): Promise<Response> {
  try {
    const query = new URL(request.url).searchParams;
    const params = parseMovieListParams(query);
    if (query.has("region")) params.region = getRequestRegion(request);
    return Response.json(await getMovies(params), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
