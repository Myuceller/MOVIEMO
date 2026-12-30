import "server-only";
import { getTranslator, type Locale } from "@moviemo/i18n";
import type { z } from "zod";
import { ApiError } from "@/server/http/errors";

const TMDB_BASE_URL = "https://api.themoviedb.org/3/";
const REQUEST_TIMEOUT_MS = 8_000;
const tmdbLanguage: Record<Locale, string> = { ko: "ko-KR", en: "en-US" };

interface TmdbRequestOptions {
  language?: Locale;
  signal?: AbortSignal;
  params?: Record<string, string>;
  /** false면 검색 결과를 서버 캐시에 저장하지 않습니다. */
  revalidate: number | false;
}

export async function tmdbRequest<T>(
  path: string,
  schema: z.ZodType<T>,
  { params = {}, language = "ko", signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS), revalidate }: TmdbRequestOptions,
): Promise<T> {
  const t = getTranslator(language);
  // 빌드 시가 아닌 실제 요청 시 읽어 토큰 없이도 빌드할 수 있게 합니다.
  const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new ApiError(503, "TMDB_NOT_CONFIGURED", t("영화 서비스를 준비 중입니다. 잠시 후 다시 시도해 주세요."));
  }

  const url = new URL(path, TMDB_BASE_URL);
  url.search = new URLSearchParams({ ...params, language: tmdbLanguage[language] }).toString();
  const started = Date.now();

  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal,
      ...(revalidate === false ? { cache: "no-store" as const } : { next: { revalidate } }),
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new ApiError(404, "MOVIE_NOT_FOUND", t("영화를 찾을 수 없습니다."));
      }
      if (response.status === 429) {
        throw new ApiError(503, "TMDB_RATE_LIMITED", t("영화 서비스가 혼잡합니다. 잠시 후 다시 시도해 주세요."));
      }
      throw new ApiError(502, "TMDB_UPSTREAM_ERROR", t("영화 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."));
    }

    const data = schema.safeParse(await response.json());
    if (!data.success) {
      throw new ApiError(502, "TMDB_INVALID_RESPONSE", t("영화 서비스의 응답을 처리하지 못했습니다."));
    }
    return data.data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // Never log messages, headers, URLs or raw errors: they can contain credentials.
    const cause = error instanceof Error ? error.cause : undefined;
    const rawCode = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
    const causeCode = typeof rawCode === "string" && /^[A-Z0-9_]{1,80}$/.test(rawCode) ? rawCode : "UNKNOWN";
    console.error("TMDB_REQUEST_FAILED", {
      causeCode,
      errorType: error instanceof TypeError ? "TypeError" : error instanceof SyntaxError ? "SyntaxError" : "Other",
      elapsedMs: Date.now() - started,
      timedOut: signal.aborted,
      tokenHasNonAscii: /[^\x20-\x7e]/.test(token),
      tokenHasWhitespace: /\s/.test(token),
      tokenHasBearerPrefix: /^Bearer\s/i.test(token),
    });
    if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) {
      throw new ApiError(504, "TMDB_TIMEOUT", t("영화 정보를 불러오는 데 시간이 오래 걸립니다. 다시 시도해 주세요."));
    }
    if (error instanceof SyntaxError) {
      throw new ApiError(502, "TMDB_INVALID_RESPONSE", t("영화 서비스의 응답을 처리하지 못했습니다."));
    }
    throw new ApiError(502, "TMDB_UNAVAILABLE", t("영화 서비스에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요."));
  }
}
