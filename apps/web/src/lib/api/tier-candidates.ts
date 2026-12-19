import { fetchMovies } from "@/lib/api/movies";
import { normalizeMovie, type ArchiveMovie } from "@/lib/archive-movies";
import type { MovieSearchFilters } from "@/types/movie";

export async function fetchTierCandidateBatch(
  query: string,
  firstPage: number,
  filters: MovieSearchFilters,
  signal: AbortSignal,
): Promise<{ movies: ArchiveMovie[]; nextPage: number | null }> {
  // Genre is applied to each upstream page for title searches. Skip sparse
  // pages in a bounded batch so the picker can keep showing progress.
  const maxPages = query && filters.genreId ? 3 : 1;
  let nextPage: number | null = firstPage;
  for (let pageCount = 0; pageCount < maxPages && nextPage !== null; pageCount++) {
    const page: number = nextPage;
    const response = await fetchMovies(query, page, signal, "korea", filters);
    nextPage = page < response.pagination.totalPages ? page + 1 : null;
    if (response.data.length) {
      return { movies: response.data.map(normalizeMovie), nextPage };
    }
  }
  return { movies: [], nextPage };
}
