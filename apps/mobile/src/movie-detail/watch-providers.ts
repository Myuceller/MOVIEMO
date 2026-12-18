import type { KoreanMovieWatchAvailability, WatchProvider } from "@scenelog/types";

export function getHttpsUrl(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("https://") || /[\s\\]/u.test(value)) {
    return null;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isWatchProvider(value: unknown): value is WatchProvider {
  return isObject(value) &&
    Number.isSafeInteger(value.id) &&
    Number.isSafeInteger(value.serviceId) &&
    typeof value.name === "string" &&
    (value.logoUrl === null || typeof value.logoUrl === "string") &&
    (value.url === undefined || typeof value.url === "string") &&
    (value.priceKrw === undefined || Number.isSafeInteger(value.priceKrw));
}

function isAvailability(value: unknown): value is KoreanMovieWatchAvailability {
  return isObject(value) &&
    typeof value.checkedAt === "string" &&
    typeof value.expiresAt === "string" &&
    (value.sourceUrl === null || typeof value.sourceUrl === "string") &&
    (value.justWatchUrl === null || typeof value.justWatchUrl === "string") &&
    (value.usesWatchmode === undefined || value.usesWatchmode === true) &&
    [value.subscriptions, value.rentals, value.purchases, value.free, value.withAds].every(
      (providers) => Array.isArray(providers) && providers.every(isWatchProvider),
    );
}

export async function fetchWatchAvailability(
  baseUrl: string,
  movieId: string,
  signal: AbortSignal,
): Promise<KoreanMovieWatchAvailability> {
  const serverUrl = baseUrl.replace(/\/+$/, "");
  const response = await fetch(
    `${serverUrl}/api/movies/${encodeURIComponent(movieId)}/watch-providers`,
    { signal, headers: { "Cache-Control": "no-store" } },
  );
  if (!response.ok) {
    throw new Error("시청처를 확인할 수 없어요.");
  }
  const availability: unknown = await response.json();
  if (!isAvailability(availability) || !(Date.parse(availability.expiresAt) > Date.now())) {
    throw new Error("최신 시청처 정보를 불러오지 못했어요.");
  }
  return availability;
}

export function getOfferGroups(availability: KoreanMovieWatchAvailability) {
  return [
    { label: "구독", providers: availability.subscriptions },
    { label: "대여", providers: availability.rentals },
    { label: "구매", providers: availability.purchases },
    { label: "무료", providers: availability.free },
    { label: "광고형", providers: availability.withAds },
  ].filter(({ providers }) => providers.length > 0);
}

export function hasYouTubeOffer(availability: KoreanMovieWatchAvailability) {
  return [...availability.rentals, ...availability.purchases].some(
    (provider) => provider.id === 192 || /youtube|유튜브/i.test(provider.name),
  );
}
