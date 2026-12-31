import { getTranslator } from "@moviemo/i18n";
import { z } from "zod";
import { authenticateMemberOrGuest } from "@/server/auth/authenticate";
import { ApiError, errorResponse } from "@/server/http/errors";
import { parseMovieLanguage } from "@/server/movies/validation";
import { searchAll } from "@/server/search/service";

export const runtime = "nodejs";
const schema = z.object({
  q: z.string().trim().min(1).max(60).refine(value => !value.includes("\0")),
  category: z.enum(["all", "movie", "person", "user"]).default("all"),
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(500)).default(1),
}).strict();

export async function GET(request: Request) {
  try {
    const user = request.headers.has("authorization") ? await authenticateMemberOrGuest(request) : null;
    const params = new URL(request.url).searchParams;
    const language = parseMovieLanguage(params);
    params.delete("language");
    const parsed = schema.safeParse(Object.fromEntries(params));
    if (!parsed.success || [...params.keys()].some(key => params.getAll(key).length > 1)) {
      const t = getTranslator(language);
      throw new ApiError(400, "INVALID_SEARCH", t("검색어는 60자 이내로 입력해 주세요."));
    }
    const { q, category, page } = parsed.data;
    const result = await searchAll(user, q, category, page, language);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
  } catch (error) { return errorResponse(error); }
}
