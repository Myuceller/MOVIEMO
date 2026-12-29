import "server-only";

import { z } from "zod";
import { tmdbRequest } from "@/server/tmdb/client";
import {
  WATCH_PROVIDER_FRESHNESS_MS,
  type MovieWatchAvailability,
  type WatchAvailability,
  type WatchProvider,
  type WatchService,
} from "@/types/watch-providers";
import { readJustWatchOffers } from "./justwatch-offers";
import { readKoreanStorefronts } from "./korean-storefronts";
import { readWatchmodeKoreanSources, type KoreanWatchmodeSource } from "./watchmode-sources";

const MAX_PARALLEL_LOOKUPS = 4;

const tmdbProviderSchema = z.object({
  provider_id: z.number().int().positive(),
  provider_name: z.string().min(1),
  logo_path: z.string().nullish(),
});

const tmdbOffersSchema = z.object({
  link: z.string().optional(),
  flatrate: z.array(tmdbProviderSchema).optional(),
  rent: z.array(tmdbProviderSchema).optional(),
  buy: z.array(tmdbProviderSchema).optional(),
  free: z.array(tmdbProviderSchema).optional(),
  ads: z.array(tmdbProviderSchema).optional(),
});

const tmdbServiceListSchema = z.object({
  results: z.array(tmdbProviderSchema.extend({
    display_priorities: z.record(z.string(), z.number()).optional(),
  })),
});

type TmdbProvider = z.infer<typeof tmdbProviderSchema>;

const koreanProviderNames: Record<number, string> = {
  2: "Apple TV 스토어",
  3: "Google Play 영화",
  8: "넷플릭스",
  97: "왓챠",
  119: "프라임 비디오",
  192: "YouTube 영화",
  337: "디즈니+",
  350: "Apple TV",
  356: "웨이브",
  1796: "넷플릭스 광고형",
  1883: "티빙",
};

const providerServiceIds: Record<number, number> = { 1796: 8 };

// 공식 한국 공개와 TMDB 반영 사이의 공백만 한시적으로 보완합니다.
const hopeNetflixRelease = {
  movieId: 1058424,
  providerId: 8,
  url: "https://www.netflix.com/kr/title/83253142",
  logoPath: "/rK1KljqmbvO9HQa1PBFLILWah72.png",
  releasedAtMs: Date.parse("2026-12-09T00:00:00+09:00"),
  verifiedUntilMs: Date.parse("2026-12-16T00:00:00+09:00"),
};

function getProviderName(providerId: number, name: string, region: string) {
  if (region === "KR") {
    return koreanProviderNames[providerId] ?? name;
  }
  return name;
}

function mapProvider(provider: TmdbProvider, region: string): WatchProvider {
  const providerId = provider.provider_id;
  const logoPath = provider.logo_path;
  return {
    id: providerId,
    serviceId: providerServiceIds[providerId] ?? providerId,
    name: getProviderName(providerId, provider.provider_name, region),
    logoUrl: logoPath && /^\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(logoPath)
      ? `https://image.tmdb.org/t/p/w92${logoPath}`
      : null,
  };
}

function mapOffers(region: string, providers: TmdbProvider[] = []) {
  return [...new Map(providers.map((provider) => [
    provider.provider_id,
    mapProvider(provider, region),
  ])).values()];
}

function getSourceUrl(link: string | undefined, region: string): string | null {
  if (!link) {
    return null;
  }
  try {
    const url = new URL(link);
    if (url.origin !== "https://www.themoviedb.org" || !url.pathname.startsWith("/movie/")) {
      return null;
    }
    if (url.username || url.password || url.searchParams.getAll("locale").some(code => code !== region)) {
      return null;
    }
    url.searchParams.set("locale", region);
    return url.href;
  } catch {
    // A malformed upstream link should not hide valid provider data.
  }
  return null;
}

async function fetchWatchAvailability(
  movieId: number,
  region: string,
  readTime = Date.now,
): Promise<WatchAvailability> {
  // 영화별 응답은 전 세계 편성을 한 번에 준다. 선택한 국가가 비면 그대로 빈 목록을 반환한다.
  const availabilitySchema = z.object({
    results: z.object({ [region]: tmdbOffersSchema.optional() }),
  });
  const [{ results }, watchmode] = await Promise.all([
    tmdbRequest(`movie/${movieId}/watch/providers`, availabilitySchema, {
      language: region === "KR" ? "ko" : "en",
      revalidate: false,
    }),
    region === "KR" ? readWatchmodeKoreanSources(movieId, readTime) : null,
  ]);
  const offers = results[region];
  const checkedAtMs = readTime();
  const subscriptions = mapOffers(region, offers?.flatrate);
  let expiresAtMs = checkedAtMs + WATCH_PROVIDER_FRESHNESS_MS;

  if (region === "KR" && movieId === hopeNetflixRelease.movieId) {
    const { providerId, url, logoPath, releasedAtMs, verifiedUntilMs } = hopeNetflixRelease;
    const netflixSubscription = subscriptions.find((provider) => provider.id === providerId);
    if (netflixSubscription) {
      netflixSubscription.url = url;
    } else if (checkedAtMs >= releasedAtMs && checkedAtMs < verifiedUntilMs) {
      const netflix = mapProvider({
        provider_id: providerId,
        provider_name: "Netflix",
        logo_path: logoPath,
      }, region);
      subscriptions.push({ ...netflix, url });
      expiresAtMs = Math.min(expiresAtMs, verifiedUntilMs);
    }
  }

  const availability: WatchAvailability = {
    region,
    checkedAt: new Date(checkedAtMs).toISOString(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    subscriptions,
    rentals: mapOffers(region, offers?.rent),
    purchases: mapOffers(region, offers?.buy),
    free: mapOffers(region, offers?.free),
    withAds: mapOffers(region, offers?.ads),
    sourceUrl: getSourceUrl(offers?.link, region),
  };
  if (watchmode && watchmode.expiresAtMs > checkedAtMs && supplementWithWatchmode(availability, watchmode.sources)) {
    availability.usesWatchmode = true;
    availability.expiresAt = new Date(Math.min(expiresAtMs, watchmode.expiresAtMs)).toISOString();
  }
  return availability;
}

export function fetchKoreanWatchAvailability(movieId: number, readTime = Date.now) {
  return fetchWatchAvailability(movieId, "KR", readTime);
}

const inFlightAvailability = new Map<string, Promise<WatchAvailability>>();

// Share simultaneous checks without retaining a snapshot after the upstream
// result. An expired or failed lookup never falls back to previous offers.
export function getWatchAvailability(movieId: number, region: string) {
  const key = `${region}:${movieId}`;
  const existing = inFlightAvailability.get(key);
  if (existing) {
    return existing;
  }

  const pending = fetchWatchAvailability(movieId, region).finally(
    () => inFlightAvailability.delete(key),
  );
  inFlightAvailability.set(key, pending);
  return pending;
}

export function getKoreanWatchAvailability(movieId: number) {
  return getWatchAvailability(movieId, "KR");
}

const providerNameAliases: Record<string, string> = {
  appletv: "appletvstore",
  appletv스토어: "appletvstore",
  appleitunes: "appletvstore",
  googleplay영화: "googleplaymovies",
  googleplay무비tv: "googleplaymovies",
  티빙: "tving",
  웨이브: "wavve",
  유튜브: "youtube",
  youtube영화: "youtube",
  쿠팡플레이: "coupangplay",
  넷플릭스: "netflix",
  넷플릭스광고형: "netflixstandardwithads",
  티빙포인트샵: "tving",
  왓챠: "watcha",
  디즈니: "disneyplus",
  disney: "disneyplus",
  amazonprimevideo: "primevideo",
  프라임비디오: "primevideo",
  youtubemovies: "youtube",
  itunes: "appletvstore",
  googleplay: "googleplaymovies",
};

function getOfferProviderKey(name: string) {
  const normalized = name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return Object.hasOwn(providerNameAliases, normalized) ? providerNameAliases[normalized] : normalized;
}

const watchmodeProviderIdentities = new Map<string, [providerId: number, logoPath: string]>([
  ["netflix", [8, "/rK1KljqmbvO9HQa1PBFLILWah72.png"]],
  ["netflixstandardwithads", [1796, "/eGUwOOIxcazwEBxqJpSN5sWEu6V.png"]],
  ["watcha", [97, "/ppQIS7UMtBwJSspSoGqDR8wO1Gr.png"]],
  ["primevideo", [119, "/gMZdpavHmxFNnLpMHwVxfqeux2g.png"]],
  ["youtube", [192, "/5Maob4o5w8oZnNeYpCDyVFD3M7X.png"]],
  ["disneyplus", [337, "/5eZ872CghnHFLB1j8grszbrx0dx.png"]],
  ["wavve", [356, "/mh1vBeclG7Eq15TjRnmyustqp3v.png"]],
  ["tving", [1883, "/w4ov8Zx73eu2TjHsDs5EmiuYKA4.png"]],
  ["googleplaymovies", [3, "/aZRENwYILujqs0RVOZutTh0BVGV.png"]],
  ["appletvstore", [2, "/qdEGArH3lKfFnAtYXMkSYk5wxuG.png"]],
  ["appletvsubscription", [350, "/v9SnyvYt0U3KGgBH3Sbh3z4yODe.png"]],
]);

const watchmodeOfferGroups = {
  sub: "subscriptions",
  rent: "rentals",
  buy: "purchases",
  free: "free",
} as const;

const WATCHMODE_WAVVE_SOURCE_ID = 515;
const wavveOfferOrigins = new Set(["https://www.wavve.com", "https://deep.wavve.com"]);

function getWatchmodePriceKrw(source: KoreanWatchmodeSource, offerUrl: URL | null) {
  const { type, price, currency } = source;
  if (type !== "rent" && type !== "buy") {
    return undefined;
  }
  if (typeof price !== "number" || !Number.isSafeInteger(price) || price <= 0) {
    return undefined;
  }
  if (currency === "KRW") {
    return price;
  }

  // 국내 웨이브 건별 결제는 Watchmode가 통화를 생략하지만 같은 상품의 가격이 원화로 확인됩니다.
  if (currency == null && source.source_id === WATCHMODE_WAVVE_SOURCE_ID &&
    offerUrl && wavveOfferOrigins.has(offerUrl.origin)) {
    return price;
  }
  return undefined;
}

function supplementWithWatchmode(availability: WatchAvailability, sources: KoreanWatchmodeSource[]) {
  let addedWatchmodeData = false;
  for (const source of sources) {
    const providerKey = getOfferProviderKey(source.name);
    const identityKey = providerKey === "appletvstore" && source.type === "sub" ? "appletvsubscription" : providerKey;
    const identity = watchmodeProviderIdentities.get(identityKey);
    const [providerId, logoPath] = identity ?? [-2_147_483_648 - source.source_id, null];
    const provider = mapProvider({
      provider_id: providerId,
      provider_name: source.name,
      logo_path: logoPath,
    }, "KR");
    const offers = availability[watchmodeOfferGroups[source.type]];
    const existing = offers.find((offer) => offer.id === providerId || getOfferProviderKey(offer.name) === providerKey);
    const webUrl = source.web_url ? URL.parse(source.web_url) : null;
    const offerUrl = webUrl?.protocol === "https:" && !webUrl.username && !webUrl.password ? webUrl : null;
    const url = offerUrl?.href;
    const priceKrw = getWatchmodePriceKrw(source, offerUrl);

    if (!existing) {
      offers.push({ ...provider, url, priceKrw });
      addedWatchmodeData = true;
    } else if (priceKrw !== undefined && priceKrw < (existing.priceKrw ?? Infinity)) {
      existing.priceKrw = priceKrw;
      existing.url = url ?? existing.url;
      addedWatchmodeData = true;
    } else if (!existing.url && url) {
      existing.url = url;
      addedWatchmodeData = true;
    }
  }
  return addedWatchmodeData;
}

function mergeStorefrontOffers(...providerLists: WatchProvider[][]) {
  const merged = new Map<string, WatchProvider>();
  for (const offers of providerLists) {
    for (const offer of offers) {
      const key = getOfferProviderKey(offer.name);
      const existing = merged.get(key);
      merged.set(key, existing ? {
        ...existing,
        logoUrl: offer.logoUrl ?? existing.logoUrl,
        url: offer.priceKrw !== undefined || existing.priceKrw === undefined
          ? offer.url ?? existing.url : existing.url ?? offer.url,
        priceKrw: offer.priceKrw ?? existing.priceKrw,
      } : offer);
    }
  }
  return [...merged.values()];
}

const inFlightKoreanMovieAvailability = new Map<number, Promise<MovieWatchAvailability>>();

async function fetchKoreanMovieWatchAvailability(movieId: number): Promise<MovieWatchAvailability> {
  const [base, partner, direct] = await Promise.all([
    getKoreanWatchAvailability(movieId),
    readJustWatchOffers(movieId),
    readKoreanStorefronts(movieId),
  ]);
  const rentalsWithLinks = base.rentals.map((offer) =>
    offer.id === 356 && direct.wavveRentalUrl ? { ...offer, url: direct.wavveRentalUrl } : offer,
  );

  return {
    ...base,
    rentals: mergeStorefrontOffers(rentalsWithLinks, partner.rentals, direct.rentals),
    purchases: mergeStorefrontOffers(base.purchases, partner.purchases, direct.purchases),
    justWatchUrl: partner.justWatchUrl ?? "https://www.justwatch.com/kr",
  };
}

export function getKoreanMovieWatchAvailability(movieId: number) {
  const existing = inFlightKoreanMovieAvailability.get(movieId);
  if (existing) {
    return existing;
  }

  const pending = fetchKoreanMovieWatchAvailability(movieId).finally(
    () => inFlightKoreanMovieAvailability.delete(movieId),
  );
  inFlightKoreanMovieAvailability.set(movieId, pending);
  return pending;
}

export async function getMovieWatchAvailability(
  movieId: number,
  region: string,
): Promise<MovieWatchAvailability> {
  if (region === "KR") {
    return getKoreanMovieWatchAvailability(movieId);
  }

  const availability = await getWatchAvailability(movieId, region);
  return { ...availability, justWatchUrl: "https://www.justwatch.com/" };
}

export async function getWatchlistAvailability(
  movieIds: number[],
  readAvailability = getKoreanWatchAvailability,
) {
  const movies: Record<string, WatchAvailability | null> = {};
  for (let index = 0; index < movieIds.length; index += MAX_PARALLEL_LOOKUPS) {
    const batch = movieIds.slice(index, index + MAX_PARALLEL_LOOKUPS);
    await Promise.all(batch.map(async (movieId) => {
      try {
        movies[movieId] = await readAvailability(movieId);
      } catch {
        movies[movieId] = null;
      }
    }));
  }
  return { movies };
}

export async function listWatchServices(region: string): Promise<WatchService[]> {
  const { results } = await tmdbRequest("watch/providers/movie", tmdbServiceListSchema, {
    params: { watch_region: region },
    language: region === "KR" ? "ko" : "en",
    revalidate: 86_400,
  });
  const regionalServices = results.filter(provider =>
    !provider.display_priorities || Object.hasOwn(provider.display_priorities, region),
  );
  const services = new Map<number, WatchService>();
  for (const provider of mapOffers(region, regionalServices)) {
    if (!services.has(provider.serviceId) || provider.id === provider.serviceId) {
      services.set(provider.serviceId, {
        id: provider.serviceId,
        name: getProviderName(provider.serviceId, provider.name, region),
        logoUrl: provider.logoUrl,
      });
    }
  }
  return [...services.values()];
}

export function listKoreanWatchServices() {
  return listWatchServices("KR");
}
