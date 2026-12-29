import { errorResponse } from "@/server/http/errors";
import { getMovie } from "@/server/movies/service";
import { parseMovieId, parseMovieLanguage } from "@/server/movies/validation";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await params;
    const language = parseMovieLanguage(new URL(request.url).searchParams);
    const movie = await getMovie(parseMovieId(id, language), language);
    return Response.json({ data: movie }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
