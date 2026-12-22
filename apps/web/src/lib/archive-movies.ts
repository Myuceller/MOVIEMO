import type { Movie, MovieDetail } from "@/types/movie";

import type { ArchiveMovie } from "@moviemo/types";
export type { ArchiveMovie } from "@moviemo/types";

export function normalizeMovie(movie: Movie | MovieDetail): ArchiveMovie {
  const detail = "director" in movie ? movie : null;
  return {
    ...movie,
    poster: movie.poster || "/images/poster-placeholder.svg",
    director: detail?.director ?? null,
    runtime: detail?.runtime ?? null,
    detailLoaded: "detailLoaded" in movie ? Boolean(movie.detailLoaded) : detail !== null,
  };
}

/** Keep saved movies available across search pages and preserve fetched details. */
export function mergeMovieCatalog(...sources: ArchiveMovie[][]): ArchiveMovie[] {
  const catalog = new Map<string, ArchiveMovie>();
  for (const movie of sources.flat()) {
    const previous = catalog.get(movie.id);
    catalog.set(movie.id, previous?.detailLoaded && !movie.detailLoaded
      ? { ...movie, director: previous.director, runtime: previous.runtime, detailLoaded: true }
      : movie);
  }
  return [...catalog.values()];
}
