import "server-only";
import { z } from "zod";
import { isExcludedLoginPosterPath } from "@/lib/login-poster-moderation";
import { getTodayInSeoul } from "@/lib/scene-model";
import { tmdbRequest } from "@/server/tmdb/client";
import { movieListItemSchema } from "@/server/tmdb/schemas";
import type { LoginPosterCandidate, LoginPosterResponse } from "@/types/login-poster";

const DISCOVERY_CACHE_SECONDS = 3_600;
const RELEASE_DATES_CACHE_SECONDS = 86_400;
const RECENT_RELEASE_DAYS = 180;
const DAY_MS = 86_400_000;
const MAX_CANDIDATES = 28;
const MAX_CONCURRENT_RELEASE_CHECKS = 7;
const allowedRatingsBySeverity = ["15", "12", "ALL"] as const;

const loginPosterMovieSchema = movieListItemSchema.omit({ genre_ids: true }).extend({
  adult: z.literal(false),
  poster_path: z.string().regex(/^\/[a-zA-Z0-9]+\.jpg$/),
});
const discoverySchema = z.object({ results: z.array(z.unknown()) });
const releaseDateSchema = z.object({
  certification: z.string().nullish(),
  release_date: z.string(),
  type: z.number().int(),
});
const releaseDatesSchema = z.object({
  results: z.array(z.object({
    iso_3166_1: z.string(),
    release_dates: z.array(releaseDateSchema),
  })),
});

type LoginPosterMovie = z.infer<typeof loginPosterMovieSchema>;
type KoreanReleaseDate = z.infer<typeof releaseDateSchema>;
type ReleaseWindow = { today: string; recentFrom: string };
type ApprovedPoster = { poster: LoginPosterCandidate; hasRecentRelease: boolean };

function isAllowedRating(certification: string): certification is LoginPosterCandidate["koreanRating"] {
  return allowedRatingsBySeverity.some(rating => rating === certification);
}

function normalizeCertification(certification: string | null | undefined) {
  return certification?.trim().toUpperCase() ?? "";
}

async function fetchPosterMovies(today: string, recentFrom?: string): Promise<LoginPosterMovie[]> {
  const params: Record<string, string> = {
    region: "KR",
    certification_country: "KR",
    "certification.lte": "15",
    include_adult: "false",
    include_video: "false",
    sort_by: "popularity.desc",
    with_release_type: "3|2",
    "release_date.lte": today,
    page: "1",
  };
  if (recentFrom) params["release_date.gte"] = recentFrom;

  const { results } = await tmdbRequest("discover/movie", discoverySchema, {
    params,
    revalidate: DISCOVERY_CACHE_SECONDS,
  });

  const movies: LoginPosterMovie[] = [];
  for (const item of results) {
    const parsed = loginPosterMovieSchema.safeParse(item);
    if (!parsed.success) continue;
    const movie = parsed.data;
    if (isExcludedLoginPosterPath(movie.poster_path)) continue;
    if (!movie.title.trim() && !movie.original_title.trim()) continue;
    movies.push(movie);
  }
  return movies;
}

function getReleasedTheatricalDate(release: KoreanReleaseDate, today: string) {
  // Discover 검색 결과의 최초 개봉일이 아닌 국내 극장 개봉·재개봉 기록을 확인한다.
  if (release.type !== 2 && release.type !== 3) return null;
  if (!isAllowedRating(normalizeCertification(release.certification))) return null;
  const releaseDate = release.release_date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) return null;
  const parsedDate = Date.parse(`${releaseDate}T00:00:00.000Z`);
  if (!Number.isFinite(parsedDate) || new Date(parsedDate).toISOString().slice(0, 10) !== releaseDate) return null;
  return releaseDate <= today ? releaseDate : null;
}

async function fetchApprovedPoster(
  movie: LoginPosterMovie,
  releaseWindow: ReleaseWindow,
  isPopularCandidate: boolean,
): Promise<ApprovedPoster | null> {
  const { results } = await tmdbRequest(`movie/${movie.id}/release_dates`, releaseDatesSchema, {
    revalidate: RELEASE_DATES_CACHE_SECONDS,
  });
  const koreanReleases = results
    .filter(region => region.iso_3166_1 === "KR")
    .flatMap(region => region.release_dates);

  // 같은 작품의 국내 관람 등급에 서로 다른 이력이 있으면 가장 엄격하게 처리한다.
  const certifications = koreanReleases.map(release => normalizeCertification(release.certification));
  if (certifications.some(certification => certification && !isAllowedRating(certification))) return null;
  const koreanRating = allowedRatingsBySeverity.find(rating => certifications.includes(rating));
  if (!koreanRating) return null;

  const theatricalDates = koreanReleases.flatMap(release => {
    const date = getReleasedTheatricalDate(release, releaseWindow.today);
    return date ? [date] : [];
  });
  const hasRecentRelease = theatricalDates.some(date => date >= releaseWindow.recentFrom);
  if (!hasRecentRelease && (!isPopularCandidate || !theatricalDates.length)) return null;

  return {
    poster: {
      movieId: movie.id,
      title: movie.title.trim() || movie.original_title.trim(),
      koreanRating,
      src: `https://image.tmdb.org/t/p/w500${movie.poster_path}`,
    },
    hasRecentRelease,
  };
}

export async function getLoginPosters(): Promise<LoginPosterResponse> {
  const today = getTodayInSeoul();
  const recentFrom = new Date(Date.parse(`${today}T00:00:00Z`) - RECENT_RELEASE_DAYS * DAY_MS)
    .toISOString().slice(0, 10);
  const releaseWindow = { today, recentFrom };

  // 장식용 영화 조회가 일부 실패하더라도 로그인 화면은 검토한 기본 포스터를 사용한다.
  const [recentMovies, popularMovies] = await Promise.all([
    fetchPosterMovies(today, recentFrom).catch(() => []),
    fetchPosterMovies(today).catch(() => []),
  ]);
  const popularMovieIds = new Set(popularMovies.map(movie => movie.id));
  const moviesById = new Map<number, LoginPosterMovie>();
  for (const movie of [...recentMovies, ...popularMovies]) {
    if (!moviesById.has(movie.id)) moviesById.set(movie.id, movie);
  }
  const candidates = Array.from(moviesById.values()).slice(0, MAX_CANDIDATES);
  const approvedPosters: ApprovedPoster[] = [];

  for (let index = 0; index < candidates.length; index += MAX_CONCURRENT_RELEASE_CHECKS) {
    const batch = candidates.slice(index, index + MAX_CONCURRENT_RELEASE_CHECKS);
    const approvedBatch = await Promise.all(batch.map(movie => (
      fetchApprovedPoster(movie, releaseWindow, popularMovieIds.has(movie.id)).catch(() => null)
    )));
    approvedPosters.push(...approvedBatch.filter((poster): poster is ApprovedPoster => poster !== null));
  }

  approvedPosters.sort((left, right) => Number(right.hasRecentRelease) - Number(left.hasRecentRelease));
  return { posters: approvedPosters.map(({ poster }) => poster) };
}
