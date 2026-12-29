import "server-only";
import type { Locale } from "@moviemo/i18n";
import { z } from "zod";
import { getTodayInSeoul } from "@/lib/scene-model";
import { tmdbRequest } from "@/server/tmdb/client";
import { createMovieListMapper } from "@/server/tmdb/mapper";
import { genresSchema, movieListItemSchema } from "@/server/tmdb/schemas";
import type { CrewRole, CrewWorks } from "@moviemo/types";

/** In order of preference: the first job found decides who is followed. */
const JOBS_BY_ROLE: Record<CrewRole, string[]> = {
  director: ["Director"],
  writer: ["Screenplay", "Writer"],
  composer: ["Original Music Composer", "Music"],
  cinematographer: ["Director of Photography"],
};
/** Leaves out shorts and extras that few people have rated. */
const MIN_VOTE_COUNT = 30;
const EXCLUDED_GENRE_IDS = [99, 10770]; // documentaries and TV movies
const MAX_WORKS_PER_ROLE = 20;
const ONE_DAY_SECONDS = 86_400;

const creditsSchema = z.object({
  crew: z.array(z.object({ id: z.number().int().positive(), name: z.string(), job: z.string() })),
});
const filmographySchema = z.object({
  crew: z.array(movieListItemSchema.extend({ job: z.string(), adult: z.boolean().optional() })),
});

type Credit = z.infer<typeof creditsSchema>["crew"][number];

function findPerson(crew: Credit[], role: CrewRole): Credit | undefined {
  const directorIds = new Set(crew.filter(credit => credit.job === "Director").map(credit => credit.id));
  const candidates = JOBS_BY_ROLE[role].flatMap(job => crew.filter(credit => credit.job === job));
  // A writer who also directed comes first, so the same person can match on both.
  return (role === "writer" && candidates.find(credit => directorIds.has(credit.id))) || candidates[0];
}

export async function getCrewWorks(movieId: number, roles: CrewRole[], language: Locale): Promise<CrewWorks[]> {
  const [{ crew }, { genres }] = await Promise.all([
    tmdbRequest(`movie/${movieId}/credits`, creditsSchema, { language, revalidate: ONE_DAY_SECONDS }),
    tmdbRequest("genre/movie/list", genresSchema, { language, revalidate: ONE_DAY_SECONDS }),
  ]);
  const mapMovie = createMovieListMapper(genres, language);
  const today = getTodayInSeoul();
  const people = roles.flatMap(role => {
    const person = findPerson(crew, role);
    return person ? [{ role, person }] : [];
  });

  return Promise.all(people.map(async ({ role, person }) => {
    const filmography = await tmdbRequest(`person/${person.id}/movie_credits`, filmographySchema, {
      language,
      revalidate: ONE_DAY_SECONDS,
    });
    const works = filmography.crew.filter(work =>
      JOBS_BY_ROLE[role].includes(work.job)
      && work.id !== movieId
      && !work.adult
      && work.vote_count >= MIN_VOTE_COUNT
      && Boolean(work.release_date && work.release_date <= today)
      && !work.genre_ids.some(genreId => EXCLUDED_GENRE_IDS.includes(genreId)),
    );
    const uniqueWorks = [...new Map(works.map(work => [work.id, work])).values()]
      .sort((a, b) => b.vote_count - a.vote_count)
      .slice(0, MAX_WORKS_PER_ROLE);

    return {
      role,
      person: { id: person.id, name: person.name },
      movies: uniqueWorks.map(mapMovie),
    };
  }));
}
