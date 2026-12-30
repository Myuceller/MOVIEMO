import type { PersonalArchive } from "@moviemo/types";

export type {
  ArchiveResponse,
  ArchiveWrite,
  PersonalArchive,
  RecordDelete,
  RecordDeleteResponse,
  RecordResponse,
  RecordWrite,
  WatchlistResponse,
  WatchlistWrite,
} from "@moviemo/types";

export const emptyArchive = (): PersonalArchive => ({ logs: [], watchlist: [], catalog: [] });
