import type { ArchiveMovie } from "./archive-movies";
import { getLatestLogsByMovie, getTodayInSeoul, type FilmLog } from "./scene-model";
import type { DiscoveryHero } from "@/types/discovery";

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
