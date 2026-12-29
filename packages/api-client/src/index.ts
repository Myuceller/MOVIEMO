import { getTranslator, type Locale } from "@moviemo/i18n";
import type {
  ApiErrorResponse,
  MovieDetail,
  MovieListResponse,
  MovieSearchFilters,
} from "@moviemo/types";

interface MovieRequest {
  /** 웹은 빈 문자열로 같은 출처를 사용하고, 앱은 서버 주소를 지정합니다. */
  baseUrl: string;
  signal: AbortSignal;
  language?: Locale;
}

interface MovieListRequest extends MovieRequest {
  region?: string;
  query: string;
  page: number;
  scope?: "korea";
  filters?: MovieSearchFilters;
}

interface MovieDetailRequest extends MovieRequest {
  id: string;
}

async function fetchMovieResponse(
  { baseUrl, signal }: MovieRequest,
  path: string,
  fallbackMessage: string,
): Promise<Response> {
  const serverUrl = baseUrl.replace(/\/+$/, "");
  const response = await fetch(`${serverUrl}/api/movies${path}`, { signal });
  if (!response.ok) {
    const body: ApiErrorResponse = await response.json();
    throw new Error(body.error?.message || fallbackMessage);
  }
  return response;
}

export async function fetchMovies(request: MovieListRequest): Promise<MovieListResponse> {
  const { query, page, scope, filters, language = "ko" } = request;
  const t = getTranslator(language);
  const params = new URLSearchParams({ page: String(page) });
  if (query) {
    params.set("query", query);
  } else if (scope) {
    params.set("scope", scope);
  }
  if (filters?.year) {
    params.set("year", filters.year);
  }
  if (filters?.genreId !== undefined) {
    params.set("genreId", String(filters.genreId));
  }
  if (filters?.sort) {
    params.set("sort", filters.sort);
  }
  if (language === "en") {
    params.set("language", language);
  }

  if (request.region) params.set("region", request.region);

  const response = await fetchMovieResponse(
    request,
    `?${params}`,
    t("영화 정보를 불러오지 못했습니다."),
  );
  return response.json();
}

export async function fetchMovieDetail(request: MovieDetailRequest): Promise<MovieDetail> {
  const t = getTranslator(request.language ?? "ko");
  const query = request.language === "en" ? "?language=en" : "";
  const response = await fetchMovieResponse(
    request,
    `/${encodeURIComponent(request.id)}${query}`,
    t("영화 상세를 불러오지 못했습니다."),
  );
  const body: { data: MovieDetail } = await response.json();
  return body.data;
}
