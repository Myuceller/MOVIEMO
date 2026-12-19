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
}

interface MovieListRequest extends MovieRequest {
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
  const { query, page, scope, filters } = request;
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

  const response = await fetchMovieResponse(
    request,
    `?${params}`,
    "영화 정보를 불러오지 못했습니다.",
  );
  return response.json();
}

export async function fetchMovieDetail(request: MovieDetailRequest): Promise<MovieDetail> {
  const response = await fetchMovieResponse(
    request,
    `/${encodeURIComponent(request.id)}`,
    "영화 상세를 불러오지 못했습니다.",
  );
  const body: { data: MovieDetail } = await response.json();
  return body.data;
}
