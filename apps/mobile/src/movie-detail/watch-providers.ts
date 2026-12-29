import { isRegionCode } from "@moviemo/i18n/region";
import { defineMessage } from "@moviemo/i18n";
import type { MovieWatchAvailability, WatchProvider } from "@moviemo/types";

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

function isAvailability(value: unknown): value is MovieWatchAvailability {
  return isObject(value) &&
    (value.region === undefined || isRegionCode(value.region)) &&
    (value.theatricalReleaseDate == null || (
      typeof value.theatricalReleaseDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(value.theatricalReleaseDate) &&
      Number.isFinite(Date.parse(value.theatricalReleaseDate))
    )) &&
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
  region?: string,
): Promise<MovieWatchAvailability> {
  const serverUrl = baseUrl.replace(/\/+$/, "");
  const query = region ? "?region=" + encodeURIComponent(region) : "";
  const response = await fetch(
    `${serverUrl}/api/movies/${encodeURIComponent(movieId)}/watch-providers${query}`,
    { signal, headers: { "Cache-Control": "no-store" } },
  );
  if (!response.ok) {
    throw new Error("시청처를 확인할 수 없어요.");
  }
  const availability: unknown = await response.json();
  if (!isAvailability(availability) || !(Date.parse(availability.expiresAt) > Date.now())) {
    throw new Error("최신 시청처 정보를 불러오지 못했어요.");
  }
  if (region && region !== "auto" && (availability.region ?? "KR") !== region) {
    throw new Error("시청 지역이 일치하지 않습니다.");
  }
  return availability;
}

export function getOfferGroups(availability: MovieWatchAvailability) {
  return [
    { label: defineMessage("구독"), providers: availability.subscriptions },
    { label: defineMessage("대여"), providers: availability.rentals },
    { label: defineMessage("구매"), providers: availability.purchases },
    { label: defineMessage("무료"), providers: availability.free },
    { label: defineMessage("광고형"), providers: availability.withAds },
  ].filter(({ providers }) => providers.length > 0);
}

export function hasYouTubeOffer(availability: MovieWatchAvailability) {
  return [...availability.rentals, ...availability.purchases].some(
    (provider) => provider.id === 192 || /youtube|유튜브/i.test(provider.name),
  );
}
