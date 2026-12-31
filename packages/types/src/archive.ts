import type { Tier } from "./tiers";
import type { ArchiveMovie } from "./archive-movie";

export type ArchiveThemeKey = "ost" | "visual" | "story" | "direction";

// 소유자는 서버가 인증 세션으로 결정한다. 요청 본문에는 userId를 넣지 않는다.
export interface ArchiveLog {
  id: string;
  movieId: string;
  rating: number | null;
  watchedOn: string;
  review: string;
  themes: Partial<Record<ArchiveThemeKey, number>>;
  tier?: Tier;
  spoiler: boolean;
  createdAt: string;
}

export interface PersonalArchive {
  logs: ArchiveLog[];
  watchlist: string[];
  catalog: ArchiveMovie[];
}

export interface ArchiveResponse {
  archive: PersonalArchive;
  revision: number;
}
export type ArchiveWrite = ArchiveResponse;

export interface RecordWrite {
  movie: ArchiveMovie;
  log: ArchiveLog;
  revision: number;
}
export type RecordResponse = RecordWrite;

export interface RecordDelete {
  logId: string;
  movieId: string;
  revision: number;
}

export interface RecordDeleteResponse extends RecordDelete {
  removedMovie: boolean;
}

export type WatchlistWrite = { revision: number } & (
  { saved: true; movie: ArchiveMovie } | { saved: false; movieId: string }
);

export interface WatchlistResponse {
  revision: number;
  saved: boolean;
  movieId: string;
  movie?: ArchiveMovie;
  removedMovie: boolean;
}
