import { errorResponse } from "@/server/http/errors";
import { parseMovieLanguage } from "@/server/movies/validation";
import { getPerson, parsePersonId } from "@/server/people/service";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await params;
    const language = parseMovieLanguage(new URL(request.url).searchParams);
    const person = await getPerson(parsePersonId(id, language), language);
    return Response.json({ data: person }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
