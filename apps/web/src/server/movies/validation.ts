import "server-only";
import { getTranslator, isLocale, type Locale } from "@moviemo/i18n";
import { z } from "zod";
import { ApiError } from "@/server/http/errors";
import type { MovieSearchFilters } from "@/types/movie";
import { crewRoles, type CrewRole } from "@moviemo/types";

const pageSchema = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().min(1).max(500));
const idSchema = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(2_147_483_647));
const querySchema = z.string().trim().max(100);
const yearSchema = z.string().regex(/^[1-9]\d{3}$/);
const crewRolesSchema = z.string().transform(value => value.split(",")).pipe(z.array(z.enum(crewRoles)).min(1).max(crewRoles.length));

export interface MovieListParams extends MovieSearchFilters {
  page: number;
  query: string;
  scope?: "korea";
  language?: Locale;
  region?: string;
}

export function parseMovieLanguage(params: URLSearchParams): Locale {
  // 구버전 앱은 언어를 보내지 않는다. 기기 언어와 관계없이 기존 한국어 응답을 유지한다.
  const language = params.get("language") ?? "ko";
  if (!isLocale(language) || params.getAll("language").length > 1) {
    throw new ApiError(400, "INVALID_QUERY", "지원하지 않는 언어입니다.");
  }
  return language;
}

export function parseMovieListParams(params: URLSearchParams): MovieListParams {
  const language = parseMovieLanguage(params);
  const t = getTranslator(language);
  const page = pageSchema.safeParse(params.get("page") ?? "1");
  const query = querySchema.safeParse(params.get("query") ?? "");
  const scope = z.literal("korea").optional().safeParse(params.get("scope") ?? undefined);
  const hasDuplicateListParam = ["page", "query", "scope"].some((parameter) =>
    params.getAll(parameter).length > 1,
  );
  if (hasDuplicateListParam || !page.success || !query.success || !scope.success) {
    throw new ApiError(400, "INVALID_QUERY", t("페이지는 1~500, 검색어는 100자 이내로 입력해 주세요."));
  }

  const year = yearSchema.optional().safeParse(params.get("year") ?? undefined);
  const genreId = idSchema.optional().safeParse(params.get("genreId") ?? undefined);
  const hasDuplicateFilter = ["year", "genreId"].some((parameter) =>
    params.getAll(parameter).length > 1,
  );
  if (hasDuplicateFilter || !year.success || !genreId.success) {
    throw new ApiError(400, "INVALID_QUERY", t("올바른 개봉 연도와 장르를 선택해 주세요."));
  }

  const sort = z.literal("acclaimed").optional().safeParse(params.get("sort") ?? undefined);
  if (params.getAll("sort").length > 1 || !sort.success) {
    throw new ApiError(400, "INVALID_QUERY", t("올바른 정렬 방식을 선택해 주세요."));
  }

  return {
    page: page.data,
    query: query.data,
    scope: scope.data,
    year: year.data,
    genreId: genreId.data,
    sort: sort.data,
    language,
  };
}

export function parseCrewRoles(params: URLSearchParams, language: Locale = "ko"): CrewRole[] {
  const roles = crewRolesSchema.safeParse(params.get("roles") ?? "");
  if (params.getAll("roles").length > 1 || !roles.success) {
    const t = getTranslator(language);
    throw new ApiError(400, "INVALID_QUERY", t("올바른 제작진 역할을 선택해 주세요."));
  }
  return [...new Set(roles.data)];
}

export function parseMovieId(value: string, language: Locale = "ko"): number {
  const id = idSchema.safeParse(value);
  if (!id.success) {
    const t = getTranslator(language);
    throw new ApiError(400, "INVALID_MOVIE_ID", t("올바른 영화 ID를 입력해 주세요."));
  }
  return id.data;
}
