import type { ArchiveMovie } from "@/lib/archive-movies";

export interface WatchedMoviesPage {
  movies: ArchiveMovie[];
  totalResults: number;
  page: number;
}
