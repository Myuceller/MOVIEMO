import type { Movie, MovieDetail } from "@/types/movie";

/** The archive can render list results before the separate detail request finishes. */
export interface ArchiveMovie extends Omit<MovieDetail, "poster"> {
  poster: string;
  detailLoaded: boolean;
}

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

/** 발견 목록은 전송량을 줄이기 위해 줄거리를 빈 문자열로 내려준다. */
export function mergeArchiveMovie(previous: ArchiveMovie | undefined, movie: ArchiveMovie): ArchiveMovie {
  if (!previous) return movie;
  const description = movie.description.trim() ? movie.description : previous.description;
  if (previous.detailLoaded && !movie.detailLoaded) {
    return { ...movie, description, director: previous.director, runtime: previous.runtime, detailLoaded: true };
  }
  return description === movie.description ? movie : { ...movie, description };
}

/** Keep saved movies available across search pages and preserve fetched details. */
export function mergeMovieCatalog(...sources: ArchiveMovie[][]): ArchiveMovie[] {
  const catalog = new Map<string, ArchiveMovie>();
  for (const movie of sources.flat()) {
    catalog.set(movie.id, mergeArchiveMovie(catalog.get(movie.id), movie));
  }
  return [...catalog.values()];
}
