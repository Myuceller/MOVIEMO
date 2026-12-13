import type {
  KoreanMovieWatchAvailability,
  KoreanWatchAvailability,
  WatchlistAvailabilityResponse,
  WatchService,
} from "@/types/watch-providers";

export const WATCH_AVAILABILITY_UPDATED = "scenelog:watch-availability-updated";

export interface WatchAvailabilityUpdate {
  movieId: string;
  availability: KoreanWatchAvailability | null;
}

export function announceWatchAvailability(update: WatchAvailabilityUpdate) {
  window.dispatchEvent(new CustomEvent<WatchAvailabilityUpdate>(
    WATCH_AVAILABILITY_UPDATED,
    { detail: update },
  ));
}

async function requestWatchData<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) {
    throw new Error("OTT 정보를 확인하지 못했어요. 다시 시도해 주세요.");
  }
  return response.json();
}

export function requestMovieWatchAvailability(
  movieId: string,
  signal: AbortSignal,
) {
  return requestWatchData<KoreanMovieWatchAvailability>(
    `/api/movies/${encodeURIComponent(movieId)}/watch-providers`,
    signal,
  );
}

export function requestWatchlistAvailability(movieIds: string[], signal: AbortSignal) {
  const params = new URLSearchParams({ ids: movieIds.join(",") });
  return requestWatchData<WatchlistAvailabilityResponse>(
    `/api/watch-providers?${params}`,
    signal,
  );
}

export async function requestKoreanWatchServices(signal: AbortSignal) {
  const { services } = await requestWatchData<{ services: WatchService[] }>(
    "/api/watch-providers/services",
    signal,
  );
  return services;
}
