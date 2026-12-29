import { fetchMovieDetail, fetchMovies } from "@moviemo/api-client";
import type { CrewRequest } from "@moviemo/domain/movie-recommendation";
import { getTranslator } from "@moviemo/i18n";
import { getClientLocale, getClientRegion } from "@moviemo/i18n/store";
import type { CrewWorks, MovieDetail, MovieListResponse } from "@moviemo/types";
import { requestJson } from "./native-api";

interface Pending<Data> {
  controller: AbortController;
  consumers: number;
  result: Promise<Data>;
}

// 계정이나 관람 기록과 무관한 영화 정보만 잠시 공유한다. 검색어가 담긴 응답은 보관하지 않는다.
function publicMovieRequests<Data>(capacity: number) {
  const recent = new Map<string, { data: Data; expiresAt: number }>();
  const pending = new Map<string, Pending<Data>>();

  async function load(key: string, signal: AbortSignal, fetchData: (signal: AbortSignal) => Promise<Data>, retain = true) {
    const t = getTranslator(getClientLocale());
    if (signal.aborted) {
      throw new Error(t("요청이 취소됐어요."));
    }
    const cached = recent.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.data;
    recent.delete(key);
    let request = pending.get(key);
    if (!request) {
      const controller = new AbortController();
      const result = fetchData(controller.signal).then(data => {
        if (retain && !controller.signal.aborted) {
          const oldest = recent.keys().next();
          if (recent.size >= capacity && !oldest.done) recent.delete(oldest.value);
          recent.set(key, { data, expiresAt: Date.now() + 5 * 60_000 });
        }
        return data;
      }).finally(() => {
        if (pending.get(key)?.controller === controller) pending.delete(key);
      });
      request = { controller, result, consumers: 0 };
      pending.set(key, request);
    }

    const shared = request;
    shared.consumers++;
    return new Promise<Data>((resolve, reject) => {
      function cancel() {
        shared.consumers--;
        if (shared.consumers === 0) {
          shared.controller.abort();
          if (pending.get(key) === shared) pending.delete(key);
        }
        reject(new Error(t("요청이 취소됐어요.")));
      }
      signal.addEventListener("abort", cancel, { once: true });
      void shared.result.then(resolve, reject).finally(() => signal.removeEventListener("abort", cancel));
    });
  }
  return load;
}

const getPage = publicMovieRequests<MovieListResponse>(16);
const getDetail = publicMovieRequests<MovieDetail>(32);
const getCredits = publicMovieRequests<CrewWorks[]>(18);

export function loadMovies(request: Parameters<typeof fetchMovies>[0]) {
  const { baseUrl, query, page, scope, filters, signal, language = getClientLocale() } = request;
  const region = request.region ?? getClientRegion();
  const key = JSON.stringify([
    baseUrl, language, region, query, page, query ? undefined : scope,
    filters?.year, filters?.genreId, filters?.sort,
  ]);
  return getPage(key, signal, sharedSignal => fetchMovies({
    ...request,
    language,
    region,
    signal: sharedSignal,
  }), !query);
}

export function loadMovieDetail(request: Parameters<typeof fetchMovieDetail>[0]) {
  const language = request.language ?? getClientLocale();
  const key = JSON.stringify([request.baseUrl, language, request.id]);
  return getDetail(key, request.signal, signal => fetchMovieDetail({ ...request, language, signal }));
}

export function loadCrewWorks(origin: string, { movieId, roles }: CrewRequest, signal: AbortSignal) {
  const query = new URLSearchParams({ roles: roles.join(",") });
  if (getClientLocale() === "en") {
    query.set("language", "en");
  }
  const path = "/api/movies/" + movieId + "/crew-works?" + query;
  return getCredits(origin + path, signal, async sharedSignal => {
    const response = await requestJson<{ data: CrewWorks[] }>(origin, path, undefined, { signal: sharedSignal });
    return response.data;
  });
}
