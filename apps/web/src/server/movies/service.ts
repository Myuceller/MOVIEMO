import "server-only";
import type { Locale } from "@moviemo/i18n";
import { tmdbRequest } from "@/server/tmdb/client";
import { createMovieListMapper, mapMovieDetail } from "@/server/tmdb/mapper";
import { genresSchema, movieDetailSchema, movieListSchema } from "@/server/tmdb/schemas";
import type { MovieDetail, MovieListResponse } from "@/types/movie";
import type { MovieListParams } from "./validation";
import { getTodayInSeoul } from "@/lib/scene-model";

const MIN_ACCLAIMED_VOTE_COUNT = 500;

export async function getMovies({
  query,
  page,
  scope,
  year,
  genreId,
  sort,
  language = "ko",
  region,
}: MovieListParams): Promise<MovieListResponse> {
  const hasFilters = year !== undefined || genreId !== undefined || sort !== undefined;
  // 기존 앱의 scope=korea를 유지하고, 새 클라이언트는 시청 국가를 별도로 전달한다.
  const isRegionalCatalog = !query && !hasFilters && scope === "korea";
  const isDiscoverCatalog = !query && (isRegionalCatalog || hasFilters);
  const params: Record<string, string> = { page: String(page) };
  let endpoint = "movie/popular";
  if (region) params.region = region;

  if (query) {
    endpoint = "search/movie";
    params.query = query;
    params.include_adult = "false";
  } else if (isDiscoverCatalog) {
    endpoint = "discover/movie";
    params.sort_by = "popularity.desc";
    params.include_adult = "false";
    if (genreId !== undefined) params.with_genres = String(genreId);
    if (sort === "acclaimed") {
      params.sort_by = "vote_average.desc";
      params["vote_count.gte"] = String(MIN_ACCLAIMED_VOTE_COUNT);
    }
    if (isRegionalCatalog) {
      params.region = region ?? "KR";
      params["release_date.lte"] = params.region === "KR"
        ? getTodayInSeoul()
        : new Date().toISOString().slice(0, 10);
    }
  }
  if (year !== undefined) params.primary_release_year = year;

  const [moviePage, { genres }] = await Promise.all([
    tmdbRequest(endpoint, movieListSchema, {
      params,
      language,
      revalidate: query ? false : 300,
    }),
    tmdbRequest("genre/movie/list", genresSchema, { language, revalidate: 86_400 }),
  ]);
  // 제목 검색 API에는 장르 필터가 없으므로 원본 페이지 범위를 유지하며 일치 항목만 보냅니다.
  const matchingMovies = query && genreId !== undefined
    ? moviePage.results.filter((movie) => movie.genre_ids.includes(genreId))
    : moviePage.results;
  return {
    data: matchingMovies.map(createMovieListMapper(genres, language)),
    pagination: {
      page: moviePage.page,
      totalPages: Math.min(moviePage.total_pages, 500),
      totalResults: moviePage.total_results,
    },
  };
}

export async function getMovie(id: number, language: Locale = "ko", signal?: AbortSignal): Promise<MovieDetail> {
  const movie = await tmdbRequest(`movie/${id}`, movieDetailSchema, {
    params: { append_to_response: "credits" },
    language,
    signal,
    revalidate: 3_600,
  });
  return mapMovieDetail(movie, language);
}
