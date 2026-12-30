import { defineMessage } from "@moviemo/i18n";
import type {
  ArchiveLog as FilmLog,
  ArchiveMovie,
  Movie,
  MovieDetail,
  PersonalArchive,
} from "@moviemo/types";

import { themes } from "@moviemo/domain";

// 게스트가 같은 ID로 계정을 연결해도 초안과 기록 저장소는 회원용으로 다시 만든다.
export function archiveSessionKey(
  origin: string,
  project: string | undefined,
  user: { id: string; is_anonymous?: boolean } | undefined,
) {
  return JSON.stringify([origin, project, user?.id, user?.is_anonymous === true]);
}

// 서버의 strict 영화 스키마에 맞춰 검색 결과나 추천 카드에 붙은 부가 필드를 제외한다.
export function toArchiveMovie(movie: Movie | MovieDetail, catalog: ArchiveMovie[]): ArchiveMovie {
  const existing = catalog.find(item => item.id === movie.id);
  const hasDetails = "director" in movie && (!("detailLoaded" in movie) || movie.detailLoaded === true);
  if (existing?.detailLoaded && !hasDetails) return existing;
  return {
    id: movie.id,
    title: movie.title,
    originalTitle: movie.originalTitle,
    genres: movie.genres,
    year: movie.year,
    rating: movie.rating,
    poster: movie.poster || "/images/poster-placeholder.svg",
    description: movie.description,
    source: movie.source,
    director: hasDetails ? movie.director : null,
    runtime: hasDetails ? movie.runtime : null,
    detailLoaded: hasDetails,
  };
}

export function seoulDate(daysFromToday = 0, now = Date.now()) {
  const offsetMs = (9 + 24 * daysFromToday) * 60 * 60 * 1000;
  return new Date(now + offsetMs).toISOString().slice(0, 10);
}

export function validViewingDate(day: string, today: string) {
  if (!day) return true;
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day) || day > today || day.startsWith("0000")) return false;
  const date = new Date(day + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function shiftMonth(month: string, offset: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function calendarCells(month: string) {
  const first = new Date(month + "-01T00:00:00Z");
  const last = new Date(first);
  last.setUTCMonth(first.getUTCMonth() + 1, 0);
  const days = Array.from({ length: last.getUTCDate() }, (_, index) =>
    month + "-" + String(index + 1).padStart(2, "0"),
  );
  const prefix = Array<string>(first.getUTCDay()).fill("");
  const suffix = Array<string>(6 - last.getUTCDay()).fill("");
  return [...prefix, ...days, ...suffix];
}

export function calendarWeeks(month: string) {
  const days = calendarCells(month);
  const weeks: string[][] = [];
  for (let start = 0; start < days.length; start += 7) {
    weeks.push(days.slice(start, start + 7));
  }
  return weeks;
}

export function isSameLog(previous: FilmLog | undefined, current: FilmLog | undefined) {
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

export const sortLabels = {
  watched: defineMessage("본 날짜 순"),
  recorded: defineMessage("기록한 순"),
  rating: defineMessage("별점 높은 순"),
  count: defineMessage("많이 본 순"),
};

export type SortOrder = keyof typeof sortLabels;

export function indexLogs(logs: FilmLog[], field: "movieId" | "watchedOn") {
  const groups = new Map<string, FilmLog[]>();
  for (const log of logs) {
    const key = log[field];
    const entries = groups.get(key);
    if (entries) entries.push(log);
    else groups.set(key, [log]);
  }
  return groups;
}

export function collectionRows(
  archive: PersonalArchive, order: SortOrder, showWatchlist: boolean, filter: "all" | "reviews" = "all",
) {
  const catalog = new Map(archive.catalog.map(movie => [movie.id, movie]));
  const logsByMovie = indexLogs(archive.logs, "movieId");
  const ids = showWatchlist ? [...archive.watchlist].reverse() : Array.from(logsByMovie.keys());
  const rows = ids.flatMap(movieId => {
    const movie = catalog.get(movieId);
    if (!movie) return [];
    const entries = logsByMovie.get(movieId) || [];
    // 대표 리뷰만 골라 보여 줘도 재관람 횟수와 상세 이력은 전체 기록을 기준으로 한다.
    const candidates = filter === "reviews" ? entries.filter(entry => entry.review.trim()) : entries;
    if (filter === "reviews" && !candidates.length) return [];
    const log = candidates.reduce<FilmLog | undefined>((latest, item) => {
      if (!latest) return item;
      if (order === "watched" && item.watchedOn !== latest.watchedOn) {
        return item.watchedOn > latest.watchedOn ? item : latest;
      }
      return item.createdAt >= latest.createdAt ? item : latest;
    }, undefined);
    return [{ movie, entries, log }];
  });
  if (showWatchlist) return rows;
  return rows.sort((left, right) => {
    if (!left.log || !right.log) return 0;
    const newest = right.log.createdAt.localeCompare(left.log.createdAt);
    if (order === "rating") return (right.log.rating ?? -1) - (left.log.rating ?? -1) || newest;
    if (order === "count") return right.entries.length - left.entries.length || newest;
    if (order === "watched") return right.log.watchedOn.localeCompare(left.log.watchedOn) || newest;
    return newest;
  });
}

export function matchesDiscoveryQuery(movie: Movie & { director?: string | null }, query: string) {
  const term = query.trim().toLowerCase();
  return !term || `${movie.title} ${movie.originalTitle} ${movie.director ?? ""}`.toLowerCase().includes(term);
}

export function matchesQuery(movie: Movie, entries: FilmLog[], query: string, genreLabel?: (genre: string) => string) {
  const term = query.trim().toLowerCase();
  if (!term) return true;
  const fields = [movie.title, movie.originalTitle, ...movie.genres];
  return fields.some(text => text.toLowerCase().includes(term))
    || movie.genres.some(genre => genreLabel?.(genre).toLowerCase().includes(term))
    || entries.some(entry => entry.review.toLowerCase().includes(term));
}

// 별점을 드래그할 때마다 전체 기록을 다시 정렬하지 않도록 영화별 최신 기록을 0.1점 단위로 묶는다.
export function indexRatingPeers(archive: PersonalArchive, currentMovieId: string) {
  const byScore = new Map<number, { movie: ArchiveMovie; log: FilmLog }[]>();
  for (const { movie, log } of collectionRows(archive, "recorded", false)) {
    if (movie.id === currentMovieId || log?.rating == null) continue;
    const score = Math.round(log.rating * 10);
    const peers = byScore.get(score);
    if (peers) peers.push({ movie, log });
    else byScore.set(score, [{ movie, log }]);
  }
  return byScore;
}
