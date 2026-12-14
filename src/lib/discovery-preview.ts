import type { ArchiveMovie } from "./archive-movies";
import { getLatestLogsByMovie, getTodayInSeoul, ratingToTier, type FilmLog } from "./scene-model";
import { getDayCover } from "./taste-profile";
import type { DiscoveryFeatures, DiscoveryHero } from "@/types/discovery";

export function buildMonthlyPreview(
  movies: ArchiveMovie[],
  logs: FilmLog[],
  userId: string,
  today = getTodayInSeoul(),
): Pick<DiscoveryHero, "monthlyCount" | "monthPosters"> {
  const moviesById = new Map(movies.map(movie => [movie.id, movie]));
  const month = today.slice(0, 7);
  const monthlyLogs = logs.filter(log => log.userId === userId && log.watchedOn.startsWith(month));
  const monthPosters = getLatestLogsByMovie(monthlyLogs, userId)
    .sort((left, right) => right.watchedOn.localeCompare(left.watchedOn))
    .flatMap(log => {
      const movie = moviesById.get(log.movieId);
      return movie ? [{ id: movie.id, poster: movie.poster }] : [];
    })
    .slice(0, 4);
  return { monthlyCount: monthlyLogs.length, monthPosters };
}

const CALENDAR_PREVIEW_DAYS = 14;

export function buildDiscoveryFeatures(
  movies: ArchiveMovie[],
  logs: FilmLog[],
  userId: string,
  today = getTodayInSeoul(),
  latestLogs = getLatestLogsByMovie(logs, userId),
): DiscoveryFeatures {
  const moviesById = new Map(movies.map(movie => [movie.id, movie]));
  const end = new Date(`${today}T00:00:00Z`);
  const days = Array.from({ length: CALENDAR_PREVIEW_DAYS }, (_, index) => {
    const day = new Date(end);
    day.setUTCDate(end.getUTCDate() - (CALENDAR_PREVIEW_DAYS - 1 - index));
    const date = day.toISOString().slice(0, 10);
    const cover = getDayCover(logs, userId, date);
    return { date, day: day.getUTCDate(), poster: cover ? moviesById.get(cover.movieId)?.poster ?? null : null };
  });
  const favourites = latestLogs
    .flatMap(log => {
      const movie = moviesById.get(log.movieId);
      return movie && log.rating !== null ? [{ movie, rating: log.rating }] : [];
    })
    .sort((left, right) => right.rating - left.rating)
    .slice(0, 3)
    .map(({ movie, rating }) => ({ id: movie.id, poster: movie.poster, tier: ratingToTier(rating) }));
  return { days, favourites };
}
