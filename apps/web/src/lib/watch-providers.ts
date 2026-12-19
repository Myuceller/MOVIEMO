import type { KoreanWatchAvailability } from "@/types/watch-providers";

export const WATCH_SERVICES_METADATA_KEY = "subscribed_watch_service_ids";

export function readSubscribedWatchServices(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const ids = value.filter(
    (id): id is number => Number.isSafeInteger(id) && id > 0 && id <= 2_147_483_647,
  );
  return [...new Set(ids)];
}

export function matchesWatchSubscriptions(
  availability: KoreanWatchAvailability | null | undefined,
  serviceIds: ReadonlySet<number>,
  nowMs: number,
) {
  return Boolean(availability &&
    Date.parse(availability.expiresAt) > nowMs &&
    availability.subscriptions.some((provider) => serviceIds.has(provider.serviceId)));
}
