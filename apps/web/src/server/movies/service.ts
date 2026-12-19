import "server-only";
import { tmdbRequest } from "@/server/tmdb/client";
import { mapMovie, mapMovieDetail } from "@/server/tmdb/mapper";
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
}: MovieListParams): Promise<MovieListResponse> {
  const hasFilters = year !== undefined || genreId !== undefined || sort !== undefined;
  const isKoreanCatalog = !query && !hasFilters && scope === "korea";
  const isDiscoverCatalog = !query && (isKoreanCatalog || hasFilters);
  const params: Record<string, string> = { page: String(page) };
  let endpoint = "movie/popular";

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
    if (isKoreanCatalog) {
      params.region = "KR";
      params["release_date.lte"] = getTodayInSeoul();
    }
  }
  if (year !== undefined) params.primary_release_year = year;

  const [moviePage, { genres }] = await Promise.all([
    tmdbRequest(endpoint, movieListSchema, {
      params,
      revalidate: query ? false : 300,
    }),
    tmdbRequest("genre/movie/list", genresSchema, { revalidate: 86_400 }),
  ]);
  const genreNames = new Map(genres.map((genre) => [genre.id, genre.name]));
  // 제목 검색 API에는 장르 필터가 없으므로 원본 페이지 범위를 유지하며 일치 항목만 보냅니다.
  const matchingMovies = query && genreId !== undefined
    ? moviePage.results.filter((movie) => movie.genre_ids.includes(genreId))
    : moviePage.results;
  return {
    data: matchingMovies.map((movie) => {
      const movieGenres = movie.genre_ids.flatMap((movieGenreId) => {
        const genreName = genreNames.get(movieGenreId);
        return genreName === undefined ? [] : [genreName];
      });
      return mapMovie(movie, movieGenres);
    }),
    pagination: {
      page: moviePage.page,
      totalPages: Math.min(moviePage.total_pages, 500),
      totalResults: moviePage.total_results,
    },
  };
}

export async function getMovie(id: number): Promise<MovieDetail> {
  const movie = await tmdbRequest(`movie/${id}`, movieDetailSchema, {
    params: { append_to_response: "credits" },
    revalidate: 3_600,
  });
  return mapMovieDetail(movie);
}
