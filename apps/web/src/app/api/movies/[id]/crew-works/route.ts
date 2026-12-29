import { errorResponse } from "@/server/http/errors";
import { getCrewWorks } from "@/server/movies/crew-works";
import { parseCrewRoles, parseMovieId, parseMovieLanguage } from "@/server/movies/validation";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await params;
    const searchParams = new URL(request.url).searchParams;
    const language = parseMovieLanguage(searchParams);
    const roles = parseCrewRoles(searchParams, language);
    const works = await getCrewWorks(parseMovieId(id, language), roles, language);
    return Response.json({ data: works }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
