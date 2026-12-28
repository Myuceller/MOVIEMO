import { getAwardCompetition } from "@/server/film-lists/competitions";

interface CompetitionContext {
  params: Promise<{ id: string; edition: string }>;
}

export async function GET(_request: Request, context: CompetitionContext) {
  const { id, edition } = await context.params;
  const competition = getAwardCompetition(id, edition);
  if (!competition) {
    return Response.json({ error: { message: "해당 회차의 명단을 찾을 수 없어요." } }, { status: 404 });
  }
  // 회원 기록이 들어가지 않는 공개 명단이다.
  return Response.json(competition, {
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
