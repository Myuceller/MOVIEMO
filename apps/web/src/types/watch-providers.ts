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

export interface KoreanWatchAvailability {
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

export interface KoreanMovieWatchAvailability extends KoreanWatchAvailability {
  justWatchUrl: string | null;
}

export interface WatchlistAvailabilityResponse {
  // Null is a lookup failure. A successful lookup may return empty provider lists.
  movies: Record<string, KoreanWatchAvailability | null>;
}
