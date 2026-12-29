import { getRequestRegion } from "@/server/movies/region";
import { getTheatricalReleaseDate } from "@/server/movies/release-date";
import { getMovieWatchAvailability } from "@/server/movies/watch-providers";
import { parseMovieId } from "@/server/movies/validation";
import { errorResponse } from "@/server/http/errors";

type MovieProviderContext = { params: Promise<{ id: string }> };

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request, { params }: MovieProviderContext) {
  try {
    const movieId = parseMovieId((await params).id);
    const region = getRequestRegion(request);
    const hasRegion = new URL(request.url).searchParams.has("region");
    const [availability, theatricalReleaseDate] = await Promise.all([
      getMovieWatchAvailability(movieId, region),
      hasRegion ? getTheatricalReleaseDate(movieId, region) : undefined,
    ]);
    return Response.json({ ...availability, theatricalReleaseDate }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
