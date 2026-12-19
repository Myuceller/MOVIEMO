import { getKoreanMovieWatchAvailability } from "@/server/movies/watch-providers";
import { parseMovieId } from "@/server/movies/validation";
import { errorResponse } from "@/server/http/errors";

type MovieProviderContext = { params: Promise<{ id: string }> };

const headers = { "Cache-Control": "no-store" };

export async function GET(_request: Request, { params }: MovieProviderContext) {
  try {
    const movieId = parseMovieId((await params).id);
    return Response.json(await getKoreanMovieWatchAvailability(movieId), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
