import "server-only";
import { getTranslator, type Locale } from "@moviemo/i18n";
import { z } from "zod";
import { ApiError } from "@/server/http/errors";
import { tmdbRequest } from "@/server/tmdb/client";
import { genresSchema, movieListItemSchema } from "@/server/tmdb/schemas";
import { createMovieListMapper } from "@/server/tmdb/mapper";
import type { PersonDetail } from "@/types/person";

const personSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  profile_path: z.string().nullish(),
  movie_credits: z.object({
    cast: z.array(movieListItemSchema.extend({
      character: z.string().nullish(),
      adult: z.boolean().optional(),
    })),
  }),
});

export function parsePersonId(value: string, language: Locale = "ko"): number {
  const id = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(id) || id > 2_147_483_647) {
    const t = getTranslator(language);
    throw new ApiError(400, "INVALID_PERSON_ID", t("올바른 인물 ID가 아닙니다."));
  }
  return id;
}

export async function getPerson(id: number, language: Locale = "ko"): Promise<PersonDetail> {
  try {
    const [person, { genres }] = await Promise.all([
      tmdbRequest(`person/${id}`, personSchema, {
        params: { append_to_response: "movie_credits" },
        language,
        revalidate: 3_600,
      }),
      tmdbRequest("genre/movie/list", genresSchema, { language, revalidate: 86_400 }),
    ]);
    const mapMovie = createMovieListMapper(genres, language);
    const movies = new Map<string, PersonDetail["movies"][number]>();
    const credits = person.movie_credits.cast.filter(movie => !movie.adult).sort((a, b) =>
      (b.release_date ?? "").localeCompare(a.release_date ?? "") || a.id - b.id,
    );
    for (const credit of credits) {
      const movieId = String(credit.id);
      const existing = movies.get(movieId);
      const character = credit.character?.trim() ?? "";
      if (existing) {
        if (character && !existing.character.split(" / ").includes(character)) {
          existing.character = [existing.character, character].filter(Boolean).join(" / ");
        }
      } else {
        movies.set(movieId, {
          ...mapMovie(credit),
          character,
        });
      }
    }
    return {
      id: person.id,
      name: person.name,
      photo: person.profile_path && /^\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(person.profile_path)
        ? `https://image.tmdb.org/t/p/w500${person.profile_path}` : null,
      movies: [...movies.values()],
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      const t = getTranslator(language);
      throw new ApiError(404, "PERSON_NOT_FOUND", t("인물을 찾을 수 없습니다."));
    }
    throw error;
  }
}
