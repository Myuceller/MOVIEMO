import { getWatchlistAvailability } from "@/server/movies/watch-providers";
import { parseMovieId } from "@/server/movies/validation";
import { ApiError, errorResponse } from "@/server/http/errors";
import { WATCH_PROVIDER_BATCH_SIZE } from "@/types/watch-providers";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const ids = params.get("ids")?.split(",") ?? [];
    if (params.getAll("ids").length !== 1 || !ids.length || ids.length > WATCH_PROVIDER_BATCH_SIZE) {
      throw new ApiError(400, "INVALID_MOVIE_IDS", "조회할 영화 목록을 확인해 주세요.");
    }
    const movieIds = [...new Set(ids.map(parseMovieId))];
    const availability = await getWatchlistAvailability(movieIds);
    return Response.json(availability, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
