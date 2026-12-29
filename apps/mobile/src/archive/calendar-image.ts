import type { ArchiveLog, ArchiveMovie } from "@moviemo/types";
import { calendarCells } from "./model";

export interface CalendarImage {
  month: string;
  logs: readonly ArchiveLog[];
  coverByDay: ReadonlyMap<string, ArchiveLog | undefined>;
  catalog: ReadonlyMap<string, ArchiveMovie>;
}

const maxTopPosters = 4;

export function summarizeCalendar({ month, logs, coverByDay, catalog }: CalendarImage) {
  const movieIds = new Set<string>();
  const dayCounts = new Map<string, number>();
  let topRating: number | null = null;
  let topLogs: ArchiveLog[] = [];
  for (const log of logs) {
    if (!log.watchedOn.startsWith(month + "-")) continue;
    movieIds.add(log.movieId);
    dayCounts.set(log.watchedOn, (dayCounts.get(log.watchedOn) ?? 0) + 1);
    if (log.rating === null) continue;
    if (topRating === null || log.rating > topRating) {
      topRating = log.rating;
      topLogs = [log];
    } else if (log.rating === topRating) {
      topLogs.push(log);
    }
  }

  // 같은 영화의 최고점 재관람은 가장 최근 관람일에 한 번만 표시한다.
  topLogs.sort((left, right) => right.watchedOn.localeCompare(left.watchedOn)
    || right.createdAt.localeCompare(left.createdAt));
  const topIds = new Set(topLogs.map(log => log.movieId));
  const topMovies = Array.from(topIds).slice(0, maxTopPosters).flatMap(id => catalog.get(id) ?? []);

  const days = calendarCells(month).map(date => {
    if (!date) return null;
    const cover = coverByDay.get(date);
    return {
      day: Number(date.slice(-2)),
      movie: cover && catalog.get(cover.movieId),
      rating: cover?.rating ?? null,
      extraCount: Math.max(0, (dayCounts.get(date) ?? 0) - 1),
    };
  });
  const weeks = Array.from({ length: days.length / 7 }, (_, index) => days.slice(index * 7, index * 7 + 7));
  const [year, number] = month.split("-").map(Number);
  return {
    year, number, weeks, count: movieIds.size,
    englishMonth: new Intl.DateTimeFormat("en-US", { month: "long" }).format(new Date(year, number - 1, 1)),
    top: topRating === null ? null : { rating: topRating, count: topIds.size, movies: topMovies },
  };
}

export type CalendarSummary = ReturnType<typeof summarizeCalendar>;
