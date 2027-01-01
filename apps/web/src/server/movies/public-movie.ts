import "server-only";
import type { Locale } from "@moviemo/i18n";
import { z } from "zod";
import { tmdbRequest } from "@/server/tmdb/client";
import { mapMovieDetail } from "@/server/tmdb/mapper";
import { movieDetailSchema } from "@/server/tmdb/schemas";

const recommendationSchema = z.object({
  id: z.number().int().positive().max(2_147_483_647),
  title: z.string().trim().min(1),
  adult: z.literal(false),
});

// 추천 응답이 비거나 일부 항목이 잘못돼도 영화 본문은 표시한다.
const publicMovieSchema = movieDetailSchema.extend({
  recommendations: z.object({
    results: z.array(recommendationSchema.nullable().catch(null)),
  }).optional().catch(undefined),
});

export async function getPublicMovie(id: number, language: Locale) {
  const movie = await tmdbRequest(`movie/${id}`, publicMovieSchema, {
    params: { append_to_response: "credits,recommendations" },
    language,
    revalidate: 3_600,
  });
  const relatedMovies = [];
  const seenIds = new Set([movie.id]);
  for (const recommendation of movie.recommendations?.results ?? []) {
    if (!recommendation || seenIds.has(recommendation.id)) continue;
    seenIds.add(recommendation.id);
    relatedMovies.push({ id: String(recommendation.id), title: recommendation.title });
    if (relatedMovies.length === 6) break;
  }
  return { movie: mapMovieDetail(movie, language), relatedMovies };
}
