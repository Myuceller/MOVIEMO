import type { ArchiveLog, ArchiveMovie, PersonalArchive } from "@moviemo/types";
import { collectionRows } from "./archive/model";

export type CandidateOrder = "watched-desc" | "watched-asc" | "rating-desc" | "rating-asc" | "recorded" | "title";
type WatchedMovie = { movie: ArchiveMovie; log: ArchiveLog };

function normalizeTitle(title: string) {
  return title.toLowerCase().replace(/\s/g, "");
}

function compareLogs(left: ArchiveLog, right: ArchiveLog, order: CandidateOrder) {
  if (order === "title") return 0;
  if (order === "recorded") return right.createdAt.localeCompare(left.createdAt);
  const direction = order.endsWith("-asc") ? 1 : -1;
  if (order === "rating-asc" || order === "rating-desc") {
    if (left.rating === null) return right.rating === null ? 0 : 1;
    if (right.rating === null) return -1;
    return direction * (left.rating - right.rating);
  }
  if (!left.watchedOn) return !right.watchedOn ? 0 : 1;
  if (!right.watchedOn) return -1;
  return direction * left.watchedOn.localeCompare(right.watchedOn);
}

export function watchedCandidates(archive: PersonalArchive, order: CandidateOrder) {
  const rows: WatchedMovie[] = [];
  // 웹과 동일하게 재관람 중 마지막에 기록한 별점과 날짜를 쓴다.
  for (const { movie, log } of collectionRows(archive, "recorded", false)) {
    if (log) rows.push({ movie, log });
  }
  return rows.sort((left, right) => compareLogs(left.log, right.log, order)
    || left.movie.title.localeCompare(right.movie.title, "ko")
    || left.movie.id.localeCompare(right.movie.id));
}

export function filterCandidates(rows: WatchedMovie[], term: string, year?: string, genre?: string) {
  const query = normalizeTitle(term);
  return rows.filter(({ movie }) => {
    if (year && String(movie.year) !== year) return false;
    if (genre && !movie.genres.some(value => value.trim() === genre)) return false;
    return !query || [movie.title, movie.originalTitle].some(title => normalizeTitle(title).includes(query));
  });
}
