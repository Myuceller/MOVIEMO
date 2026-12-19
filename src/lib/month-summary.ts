import type { AccountId, FilmLog } from "./scene-model";
import { getDayCover } from "./taste-profile";

export interface MonthSummary {
  year: number;
  monthNumber: number;
  /** Empty cells before the 1st in a Sunday-first calendar. */
  leadingBlankCount: number;
  days: { day: number; coverLog: FilmLog | null; extraLogCount: number }[];
  movieCount: number;
  topRating: number | null;
  /** Movies that share the month's best rating, most recently watched first. */
  topMovieIds: string[];
}

interface MonthSummaryInput {
  /** "YYYY-MM" */
  month: string;
  logs: FilmLog[];
  userId: AccountId;
  /** Chosen cover log id by date, as used by the diary calendar. */
  coverLogIds?: Record<string, string>;
}

export function buildMonthSummary({ month, logs, userId, coverLogIds }: MonthSummaryInput): MonthSummary {
  const [year, monthNumber] = month.split("-").map(Number);
  const monthLogs = logs.filter(log => log.userId === userId && log.watchedOn.startsWith(`${month}-`));
  const dayCount = new Date(year, monthNumber, 0).getDate();

  const days = Array.from({ length: dayCount }, (_, index) => {
    const day = index + 1;
    const date = `${month}-${String(day).padStart(2, "0")}`;
    const logCount = monthLogs.filter(log => log.watchedOn === date).length;
    const coverLog = getDayCover(monthLogs, userId, date, coverLogIds?.[date]) ?? null;
    return { day, coverLog, extraLogCount: Math.max(0, logCount - 1) };
  });

  const ratings = monthLogs.flatMap(log => (log.rating === null ? [] : [log.rating]));
  const topRating = ratings.length ? Math.max(...ratings) : null;
  const topLogs = monthLogs
    .filter(log => topRating !== null && log.rating === topRating)
    .sort((leftLog, rightLog) =>
      rightLog.watchedOn.localeCompare(leftLog.watchedOn) || rightLog.createdAt.localeCompare(leftLog.createdAt));

  return {
    year,
    monthNumber,
    leadingBlankCount: new Date(year, monthNumber - 1, 1).getDay(),
    days,
    movieCount: new Set(monthLogs.map(log => log.movieId)).size,
    topRating,
    topMovieIds: [...new Set(topLogs.map(log => log.movieId))],
  };
}
