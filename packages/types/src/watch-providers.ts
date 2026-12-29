export const WATCHMODE_ATTRIBUTION_URL = "https://www.watchmode.com/";
export const WATCH_PROVIDER_BATCH_SIZE = 12;
export const WATCH_PROVIDER_FRESHNESS_MS = 4 * 60 * 60 * 1000;

export interface WatchProvider {
  id: number;
  serviceId: number;
  name: string;
  logoUrl: string | null;
  url?: string;
  priceKrw?: number;
}

export interface WatchService {
  id: number;
  name: string;
  logoUrl: string | null;
}

export interface WatchAvailability {
  /** 조회한 국가의 두 자리 코드. 이전 버전의 한국 응답에는 없을 수 있다. */
  region?: string;
  checkedAt: string;
  expiresAt: string;
  subscriptions: WatchProvider[];
  rentals: WatchProvider[];
  purchases: WatchProvider[];
  free: WatchProvider[];
  withAds: WatchProvider[];
  sourceUrl: string | null;
  usesWatchmode?: true;
}

export interface MovieWatchAvailability extends WatchAvailability {
  justWatchUrl: string | null;
  /** 현지 극장 개봉일. 개봉 정보가 없으면 null, 조회하지 않았거나 실패하면 생략한다. */
  theatricalReleaseDate?: string | null;
}

export type KoreanWatchAvailability = WatchAvailability;
export type KoreanMovieWatchAvailability = MovieWatchAvailability;

export interface WatchlistAvailabilityResponse {
  region?: string;
  // Null is a lookup failure. A successful lookup may return empty provider lists.
  movies: Record<string, WatchAvailability | null>;
}
