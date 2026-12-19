import { errorResponse } from "@/server/http/errors";
import { getCrewWorks } from "@/server/movies/crew-works";
import { parseCrewRoles, parseMovieId } from "@/server/movies/validation";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await params;
    const roles = parseCrewRoles(new URL(request.url).searchParams);
    return Response.json({ data: await getCrewWorks(parseMovieId(id), roles) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
