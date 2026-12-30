export type { ApiErrorResponse } from "./api";
export const MOBILE_APP_ID = "com.myuceller.moviemo";
export const MOBILE_AUTH_CALLBACK = MOBILE_APP_ID + "://auth/callback";
export const MOBILE_AUTH_STATE_PARAM = "moviemo_state";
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
  type MovieWatchAvailability,
  type WatchAvailability,
  type WatchlistAvailabilityResponse,
  type WatchProvider,
  type WatchService,
} from "./watch-providers";
export type { ArchiveMovie } from "./archive-movie";
export * from "./social";
export * from "./public-social";
export * from "./group";
export * from "./group-movie";
export * from "./film-list";
export * from "./list-discovery";
export * from "./tier-list";
export * from "./archive";
export * from "./tiers";
export * from "./recommendation";
