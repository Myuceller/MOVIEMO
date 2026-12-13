import "server-only";

import { z } from "zod";
import type { WatchProvider } from "@/types/watch-providers";

const PARTNER_BASE_URL = "https://apis.justwatch.com/contentpartner/v2/content";
const KOREAN_LOCALE = "ko_KR";
const PARTNER_TIMEOUT_MS = 3_000;
const PROVIDER_CACHE_SECONDS = 86_400;

const partnerOfferSchema = z.object({
  monetization_type: z.string(),
  provider_id: z.number().int().positive(),
  currency: z.string().nullish(),
  retail_price: z.number().nullish(),
  available_to: z.string().nullish(),
  urls: z.object({ standard_web: z.string().optional() }).nullish(),
});

const partnerTitleSchema = z.object({
  full_path: z.string().optional(),
  offers: z.array(partnerOfferSchema).nullish(),
});

const partnerProvidersSchema = z.array(z.object({
  id: z.number().int().positive(),
  clear_name: z.string().min(1),
  icon_url: z.string().nullish(),
}));

function partnerRequest(path: string, token: string, movieId?: number) {
  const url = new URL(PARTNER_BASE_URL + path);
  url.searchParams.set("token", token);
  if (movieId !== undefined) {
    url.searchParams.set("id", String(movieId));
  }
  return fetch(url, {
    headers: { Accept: "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(PARTNER_TIMEOUT_MS),
    ...(movieId === undefined ? { next: { revalidate: PROVIDER_CACHE_SECONDS } } : { cache: "no-store" }),
  });
}

function getHttpsUrl(value?: string | null) {
  const url = value ? URL.parse(value) : null;
  return url?.protocol === "https:" && !url.username && !url.password ? url : null;
}

function getLogoUrl(iconUrl?: string | null) {
  const url = getHttpsUrl(iconUrl);
  return url?.origin === "https://images.justwatch.com" && url.pathname.startsWith("/icon/") && !url.search
    ? url.href : null;
}

function getKoreanTitleUrl(fullPath?: string) {
  return fullPath && /^\/kr\/movie\/[^/?#]+$/.test(fullPath)
    ? new URL(fullPath, "https://www.justwatch.com").href : null;
}

function isAvailable(availableTo?: string | null) {
  if (!availableTo) {
    return true;
  }
  const expiresAt = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(availableTo)
    ? availableTo + "T00:00:00+09:00" : availableTo);
  return expiresAt > Date.now();
}

interface PartnerOffers {
  rentals: WatchProvider[];
  purchases: WatchProvider[];
  justWatchUrl: string | null;
}

export async function readJustWatchOffers(movieId: number): Promise<PartnerOffers> {
  const empty: PartnerOffers = { rentals: [], purchases: [], justWatchUrl: null };
  const token = process.env.JUSTWATCH_PARTNER_TOKEN?.trim();
  if (!token) {
    return empty;
  }

  try {
    const [titleResponse, providersResponse] = await Promise.all([
      partnerRequest(`/offers/object_type/movie/id_type/tmdb/locale/${KOREAN_LOCALE}`, token, movieId),
      partnerRequest(`/providers/all/locale/${KOREAN_LOCALE}`, token),
    ]);
    if (!titleResponse.ok || !providersResponse.ok) {
      return empty;
    }
    const [title, providers] = await Promise.all([
      titleResponse.json().then((data) => partnerTitleSchema.safeParse(data)),
      providersResponse.json().then((data) => partnerProvidersSchema.safeParse(data)),
    ]);
    if (!title.success || !providers.success) {
      return empty;
    }
    const justWatchUrl = getKoreanTitleUrl(title.data.full_path);
    if (!justWatchUrl) {
      return empty;
    }

    const providersById = new Map(providers.data.map((provider) => [provider.id, provider]));
    const rentals = new Map<number, WatchProvider>();
    const purchases = new Map<number, WatchProvider>();
    for (const offer of title.data.offers ?? []) {
      const { provider_id: providerId, retail_price: priceKrw, monetization_type: offerType } = offer;
      if ((offerType !== "rent" && offerType !== "buy") ||
          (offer.currency && offer.currency !== "KRW") || !isAvailable(offer.available_to)) {
        continue;
      }
      const provider = providersById.get(providerId);
      if (!provider) {
        continue;
      }
      const offers = offerType === "rent" ? rentals : purchases;
      const price = offer.currency === "KRW" && typeof priceKrw === "number" &&
        Number.isSafeInteger(priceKrw) && priceKrw > 0 ? priceKrw : undefined;
      const current = offers.get(providerId);
      if (current && (current.priceKrw ?? Infinity) <= (price ?? Infinity)) {
        continue;
      }
      // Keep the partner's IDs distinct from TMDB IDs. Detail offers are merged by provider name.
      offers.set(providerId, {
        id: -providerId,
        serviceId: -providerId,
        name: provider.clear_name,
        logoUrl: getLogoUrl(provider.icon_url),
        url: getHttpsUrl(offer.urls?.standard_web)?.href,
        priceKrw: price,
      });
    }
    return { rentals: [...rentals.values()], purchases: [...purchases.values()], justWatchUrl };
  } catch {
    return empty;
  }
}
