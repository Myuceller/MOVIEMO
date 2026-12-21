export type { ApiErrorResponse } from "./api";
export const MOBILE_LOGIN_TIMEOUT_MS = 5 * 60_000;
export type {
  Movie,
  MovieDetail,
  MovieGenre,
  MovieListResponse,
  MovieSearchFilters,
} from "./movie";
export {
  WATCHMODE_ATTRIBUTION_URL,
  WATCH_PROVIDER_BATCH_SIZE,
  WATCH_PROVIDER_FRESHNESS_MS,
  type KoreanMovieWatchAvailability,
  type KoreanWatchAvailability,
  type WatchlistAvailabilityResponse,
  type WatchProvider,
  type WatchService,
} from "./watch-providers";
