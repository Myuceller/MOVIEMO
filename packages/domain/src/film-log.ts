import type { ArchiveLog, ArchiveThemeKey } from "@moviemo/types";

export type AccountId = string;
export type ThemeKey = ArchiveThemeKey;
export interface FilmLog extends ArchiveLog {
  userId: AccountId;
}

export const themes: { key: ThemeKey; label: string; english: string; color: string; symbol: string }[] = [
  { key: "ost", label: "OST", english: "SOUND & FEELING", color: "#e5c568", symbol: "♫" },
  { key: "visual", label: "미장센", english: "IN EVERY FRAME", color: "#bed7df", symbol: "▣" },
  { key: "story", label: "스토리", english: "BETWEEN THE LINES", color: "#deb0a3", symbol: "Aa" },
  { key: "direction", label: "연출", english: "BEHIND THE CAMERA", color: "#c5d3ae", symbol: "◉" },
];

export function isSameLog(previous: ArchiveLog | undefined, current: ArchiveLog | undefined) {
  if (!previous || !current) return previous === current;
  return previous.id === current.id
    && previous.movieId === current.movieId
    && previous.watchedOn === current.watchedOn
    && previous.createdAt === current.createdAt
    && previous.review === current.review
    && previous.spoiler === current.spoiler
    && previous.rating === current.rating
    && previous.tier === current.tier
    && themes.every(({ key }) => previous.themes[key] === current.themes[key]);
}

export function getLatestLogsByMovie(logs: FilmLog[], userId: AccountId): FilmLog[] {
  const latestLogsByMovieId = new Map<string, FilmLog>();
  [...logs]
    .filter((log) => log.userId === userId)
    .sort((filmLog, b) => filmLog.createdAt.localeCompare(b.createdAt))
    .forEach((log) => latestLogsByMovieId.set(log.movieId, log));
  return [...latestLogsByMovieId.values()];
}
