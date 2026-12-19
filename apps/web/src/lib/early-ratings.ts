import type { ArchiveMovie } from "./archive-movies";
import type { FilmLog } from "./scene-model";

/** 취향 카드가 생기기 전의 기록자에게 보여줄, 직접 평가한 영화. */
export type EarlyRating = { id: string; title: string; rating: number; genres: string[] };

export const EARLY_RATING_LIMIT = 3;

/** `latestLogs`는 영화마다 최신 기록 하나씩이다. 최근에 본 영화부터 몇 편만 고른다. */
export function buildEarlyRatings(movies: ArchiveMovie[], latestLogs: FilmLog[]): EarlyRating[] {
  const byId = new Map(movies.map(movie => [movie.id, movie]));
  return latestLogs
    .filter((log): log is FilmLog & { rating: number } => log.rating !== null && byId.has(log.movieId))
    .sort((a, b) => (b.watchedOn || b.createdAt).localeCompare(a.watchedOn || a.createdAt))
    .slice(0, EARLY_RATING_LIMIT)
    .map(log => { const movie = byId.get(log.movieId)!; return { id: movie.id, title: movie.title, rating: log.rating, genres: movie.genres.slice(0, 2) }; });
}
