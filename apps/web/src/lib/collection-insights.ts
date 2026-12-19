import type { ArchiveMovie } from "./archive-movies";
import { getLatestLogsByMovie, type AccountId, type FilmLog } from "./scene-model";

export function ratingPeers(movies: ArchiveMovie[], logs: FilmLog[], user: AccountId, currentMovieId: string, rating: number | null) {
  if (rating === null || !Number.isFinite(rating)) return [];
  const catalog = new Map(movies.map(movie => [movie.id, movie]));
  return getLatestLogsByMovie(logs, user)
    .filter(log => log.movieId !== currentMovieId && log.rating !== null && Math.round(log.rating * 10) === Math.round(rating * 10))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .flatMap(log => { const movie = catalog.get(log.movieId); return movie ? [{ movie, log }] : []; });
}

export type ViewingArchiveSort = "watched" | "record" | "rating" | "count";

export function viewingArchive(movies: ArchiveMovie[], logs: FilmLog[], user: AccountId, sort: ViewingArchiveSort = "watched") {
  const catalog = new Map(movies.map(movie => [movie.id, movie]));
  const groups = new Map<string, FilmLog[]>();
  for (const log of logs) {
    if (log.userId !== user || !catalog.has(log.movieId)) continue;
    const entries = groups.get(log.movieId) ?? [];
    entries.push(log);
    groups.set(log.movieId, entries);
  }
  return [...groups].map(([movieId, entries]) => {
    // As in getLatestLogsByMovie, the last stored record wins if creation times are identical.
    const latestRecorded = entries.reduce((latest, entry) => entry.createdAt >= latest.createdAt ? entry : latest);
    // Unknown viewing dates stay last. Never present the creation date as a viewing date.
    const ordered = entries.sort((a, b) => b.watchedOn.localeCompare(a.watchedOn) || b.createdAt.localeCompare(a.createdAt));
    const rowEntry = sort === "watched" ? ordered[0] : latestRecorded;
    const rowDay = sort === "record" ? rowEntry.createdAt.slice(0, 10) : rowEntry.watchedOn;
    return { movie: catalog.get(movieId)!, entries: ordered, rowEntry, rowDay };
  }).sort((a, b) => {
    const byRecordedAt = b.rowEntry.createdAt.localeCompare(a.rowEntry.createdAt);
    if (sort === "rating") return (b.rowEntry.rating ?? -1) - (a.rowEntry.rating ?? -1) || byRecordedAt;
    if (sort === "count") return b.entries.length - a.entries.length || byRecordedAt;
    if (sort === "watched") return b.rowDay.localeCompare(a.rowDay) || byRecordedAt;
    return byRecordedAt;
  });
}
