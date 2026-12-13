import type { ArchiveMovie } from "./archive-movies";

export type TierMovieFilters = { year: string; genre: string };

/** Keep active choices available when the next search-results page contains no match. */
export function getTierMovieFilterOptions(movies: ArchiveMovie[], filters: TierMovieFilters) {
  const years = new Set<string>();
  const genres = new Set<string>();
  for (const movie of movies) {
    if (movie.year !== null && Number.isInteger(movie.year) && movie.year > 0) {
      years.add(String(movie.year));
    }
    for (const genre of movie.genres) {
      const name = genre.trim();
      if (name) genres.add(name);
    }
  }
  if (filters.year) years.add(filters.year);
  if (filters.genre) genres.add(filters.genre);
  return {
    years: [...years].sort((left, right) => Number(right) - Number(left)),
    genres: [...genres].sort((left, right) => left.localeCompare(right, "ko")),
  };
}

/** Filter the already sorted candidates without changing their order. */
export function filterTierMovieCandidates(movies: ArchiveMovie[], filters: TierMovieFilters) {
  return movies.filter((movie) => {
    const matchesYear = !filters.year || String(movie.year) === filters.year;
    const matchesGenre = !filters.genre || movie.genres.some((genre) => genre.trim() === filters.genre);
    return matchesYear && matchesGenre;
  });
}
