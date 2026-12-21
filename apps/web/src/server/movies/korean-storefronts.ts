import "server-only";

import { z } from "zod";
import { siteUrl } from "@/lib/site-url";
import { tmdbRequest } from "@/server/tmdb/client";
import type { WatchProvider } from "@/types/watch-providers";
import { readTvingPointShopPurchase } from "./tving-purchases";

const STORE_TIMEOUT_MS = 2_500;
const IDENTIFIER_CACHE_SECONDS = 86_400;
const ITUNES_MOVIE_PROPERTY = "P6398";
const APPLE_STORE = {
  id: 2,
  serviceId: 2,
  name: "Apple TV 스토어",
  logoUrl: "https://image.tmdb.org/t/p/w92/qdEGArH3lKfFnAtYXMkSYk5wxuG.png",
};

// Known title links supplement automatic lookup where the catalog lacks an ID.
const dunePartTwo = {
  movieId: 693134,
  appleTrackId: "1725365997",
  tvingContentId: "M000380400",
  wavveUrl: "https://deep.wavve.com/content/MV_CD01_WR0000011736",
};

// 한국 YouTube 영화 스토어에서 구매 버튼이 확인된 본편 링크입니다.
const koreanYouTubePurchaseUrls: Partial<Record<number, string>> = {
  1368337: "https://www.youtube.com/watch?v=wil436hZdjc&gl=KR&hl=ko",
};

const externalIdsSchema = z.object({ wikidata_id: z.string().nullish() });
const appleIdClaimsSchema = z.object({
  claims: z.object({
    P6398: z.array(z.object({
      rank: z.string(),
      mainsnak: z.object({
        datavalue: z.object({ value: z.string() }).optional(),
      }),
    })).optional(),
  }),
});

const appleResultsSchema = z.object({
  results: z.array(z.object({
    kind: z.string().optional(),
    trackId: z.number().int().optional(),
    country: z.string().optional(),
    currency: z.string().optional(),
    trackViewUrl: z.string().optional(),
    trackPrice: z.number().nullish(),
    trackHdPrice: z.number().nullish(),
    trackRentalPrice: z.number().nullish(),
    trackHdRentalPrice: z.number().nullish(),
  })),
});

function fetchStorefront(url: URL | string) {
  return fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
    headers: { "Accept-Language": "ko-KR,ko;q=0.9" },
  });
}

async function findAppleTrackIds(movieId: number) {
  if (movieId === dunePartTwo.movieId) {
    return [dunePartTwo.appleTrackId];
  }

  const { wikidata_id: wikidataId } = await tmdbRequest(
    `movie/${movieId}/external_ids`, externalIdsSchema, { revalidate: IDENTIFIER_CACHE_SECONDS },
  );
  if (!wikidataId || !/^Q[1-9]\d*$/.test(wikidataId)) {
    return [];
  }

  const url = new URL("https://www.wikidata.org/w/api.php");
  url.search = new URLSearchParams({
    action: "wbgetclaims",
    entity: wikidataId,
    property: ITUNES_MOVIE_PROPERTY,
    format: "json",
    formatversion: "2",
  }).toString();
  const response = await fetch(url, {
    headers: { "User-Agent": `Moviemo/1.0 (${siteUrl})`, Accept: "application/json" },
    next: { revalidate: IDENTIFIER_CACHE_SECONDS },
    redirect: "error",
    signal: AbortSignal.timeout(STORE_TIMEOUT_MS),
  });
  if (!response.ok) {
    return [];
  }

  const parsed = appleIdClaimsSchema.safeParse(await response.json());
  if (!parsed.success) {
    return [];
  }
  const trackIds = new Set<string>();
  for (const claim of parsed.data.claims.P6398 ?? []) {
    const trackId = claim.mainsnak.datavalue?.value;
    if (claim.rank !== "deprecated" && trackId && /^[1-9]\d{2,12}$/.test(trackId)) {
      trackIds.add(trackId);
    }
  }
  return [...trackIds].slice(0, 50);
}

function findPriceKrw(prices: (number | null | undefined)[]) {
  const availablePrices = prices.filter(
    (price): price is number => typeof price === "number" && Number.isSafeInteger(price) && price > 0,
  );
  return availablePrices.length ? Math.min(...availablePrices) : undefined;
}

function getAppleMovieUrl(trackId: number, storeUrl?: string) {
  if (storeUrl) {
    const url = URL.parse(storeUrl);
    if (url?.origin === "https://itunes.apple.com" && url.pathname.startsWith("/kr/movie/") &&
        url.pathname.endsWith(`/id${trackId}`)) {
      return `${url.origin}${url.pathname}`;
    }
  }
  return `https://itunes.apple.com/kr/movie/id${trackId}`;
}

function selectCheapestOffer(offers: WatchProvider[], url: string, priceKrw: number | undefined) {
  if (priceKrw !== undefined && (offers[0]?.priceKrw ?? Infinity) > priceKrw) {
    offers[0] = { ...APPLE_STORE, url, priceKrw };
  }
}

async function readAppleOffers(movieId: number): Promise<Pick<StorefrontOffers, "rentals" | "purchases">> {
  const rentals: WatchProvider[] = [];
  const purchases: WatchProvider[] = [];
  const trackIds = await findAppleTrackIds(movieId);
  if (trackIds.length === 0) {
    return { rentals, purchases };
  }
  const url = new URL("https://itunes.apple.com/lookup");
  url.search = new URLSearchParams({ id: trackIds.join(","), country: "kr", entity: "movie" }).toString();
  const response = await fetchStorefront(url);
  if (!response.ok) {
    return { rentals, purchases };
  }

  const parsed = appleResultsSchema.safeParse(await response.json());
  if (!parsed.success) {
    return { rentals, purchases };
  }
  for (const title of parsed.data.results) {
    if (!title.trackId || !trackIds.includes(String(title.trackId)) || title.kind !== "feature-movie" ||
        title.country !== "KOR" || title.currency !== "KRW") {
      continue;
    }
    const movieUrl = getAppleMovieUrl(title.trackId, title.trackViewUrl);
    selectCheapestOffer(purchases, movieUrl, findPriceKrw([title.trackPrice, title.trackHdPrice]));
    selectCheapestOffer(rentals, movieUrl, findPriceKrw([title.trackRentalPrice, title.trackHdRentalPrice]));
  }
  return { rentals, purchases };
}

async function readDuneTvingPurchase(): Promise<WatchProvider | null> {
  const { tvingContentId } = dunePartTwo;
  const url = `https://www.tving.com/contents/${tvingContentId}`;
  const response = await fetchStorefront(url);
  if (!response.ok) {
    return null;
  }
  const page = await response.text();
  // TVING labels individually purchased films with a public purchase badge.
  if (!page.includes(`"cms_item_id":"${tvingContentId}"`) || !/<span\b[^>]*>\s*구매\s*<\/span>/u.test(page)) {
    return null;
  }
  return {
    id: 1883,
    serviceId: 1883,
    name: "티빙",
    logoUrl: "https://image.tmdb.org/t/p/w92/w4ov8Zx73eu2TjHsDs5EmiuYKA4.png",
    url,
  };
}

interface StorefrontOffers {
  wavveRentalUrl?: string;
  rentals: WatchProvider[];
  purchases: WatchProvider[];
}

export async function readKoreanStorefronts(movieId: number): Promise<StorefrontOffers> {
  const isDunePartTwo = movieId === dunePartTwo.movieId;
  const [apple, tvingPurchase] = await Promise.all([
    readAppleOffers(movieId).catch(() => ({ rentals: [], purchases: [] })),
    (isDunePartTwo ? readDuneTvingPurchase() : readTvingPointShopPurchase(movieId)).catch(() => null),
  ]);
  const purchases = tvingPurchase ? [tvingPurchase, ...apple.purchases] : [...apple.purchases];
  const youtubePurchaseUrl = koreanYouTubePurchaseUrls[movieId];
  if (youtubePurchaseUrl) {
    purchases.push({
      id: 192,
      serviceId: 192,
      name: "YouTube 영화",
      logoUrl: "https://image.tmdb.org/t/p/w92/5Maob4o5w8oZnNeYpCDyVFD3M7X.png",
      url: youtubePurchaseUrl,
    });
  }

  return {
    wavveRentalUrl: isDunePartTwo ? dunePartTwo.wavveUrl : undefined,
    rentals: apple.rentals,
    purchases,
  };
}
