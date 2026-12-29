import * as movieApi from "@moviemo/api-client";
import { getClientLocale, getClientRegion } from "@moviemo/i18n/store";
import type { MovieDetail, MovieListResponse, MovieSearchFilters } from "@/types/movie";

/** 브라우저는 같은 도메인의 Next.js API만 호출합니다. */
export function fetchMovies(
  query: string,
  page: number,
  signal: AbortSignal,
  scope?: "korea",
  filters?: MovieSearchFilters,
): Promise<MovieListResponse> {
  return movieApi.fetchMovies({
    baseUrl: "",
    query,
    page,
    signal,
    scope,
    filters,
    language: getClientLocale(),
    region: getClientRegion(),
  });
}

export function fetchMovieDetail(id: string, signal: AbortSignal): Promise<MovieDetail> {
  return movieApi.fetchMovieDetail({ baseUrl: "", id, signal, language: getClientLocale() });
}
