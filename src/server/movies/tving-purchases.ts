import "server-only";

import { z } from "zod";
import type { MovieDetail } from "@/types/movie";
import type { WatchProvider } from "@/types/watch-providers";
import { getMovie } from "./service";

const TVING_ORIGIN = "https://www.tving.com";
const POINT_SHOP_PATH = "/more/special/SP0214";
const POINT_SHOP_CACHE_SECONDS = 300;
const REQUEST_TIMEOUT_MS = 2_500;
const MAX_RUNTIME_DIFFERENCE_MINUTES = 4;

const pageDataSchema = z.object({ props: z.object({ pageProps: z.unknown() }) });
const catalogItemSchema = z.object({
  code: z.string().regex(/^M\d{9}$/),
  title: z.string(),
  label: z.object({ isTvod: z.literal(true) }),
});
const catalogPageSchema = z.object({
  data: z.object({
    bands: z.array(z.object({ items: z.array(z.unknown()).optional() })),
  }),
});
const pointShopSchema = z.object({
  dehydratedState: z.object({
    queries: z.array(z.object({
      queryKey: z.array(z.unknown()),
      state: z.object({ data: z.object({ pages: z.array(catalogPageSchema) }).optional() }),
    })),
  }),
});
const titlePageSchema = z.object({
  programCode: z.string(),
  contentType: z.literal("movie"),
  isPreRelease: z.literal(false),
  saleStatus: z.literal(1),
  contentResultCtaText: z.string(),
  contentInfo: z.object({
    code: z.string(),
    title: z.string(),
    product_year: z.number().int(),
    duration: z.number().positive(),
  }),
});

function readTvingPageProps(html: string) {
  const serializedData = /<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/u.exec(html)?.[1];
  if (!serializedData) {
    return null;
  }
  const pageData = pageDataSchema.safeParse(JSON.parse(serializedData));
  return pageData.success ? pageData.data.props.pageProps : null;
}

function normalizeTvingMovieTitle(title: string) {
  return title
    .replace(/\s*\(부가영상 제공\)\s*$/u, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

async function findTvingPointShopMovieIds(movie: MovieDetail) {
  const response = await fetch(TVING_ORIGIN + POINT_SHOP_PATH, {
    next: { revalidate: POINT_SHOP_CACHE_SECONDS },
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    return [];
  }
  const pointShop = pointShopSchema.safeParse(readTvingPageProps(await response.text()));
  if (!pointShop.success) {
    return [];
  }
  const movieTitles = new Set([movie.title, movie.originalTitle].map(normalizeTvingMovieTitle));
  const contentIds = new Set<string>();
  for (const query of pointShop.data.dehydratedState.queries) {
    if (query.queryKey[0] !== "/bff/web/v3" + POINT_SHOP_PATH) {
      continue;
    }
    for (const { data } of query.state.data?.pages ?? []) {
      for (const band of data.bands) {
        for (const item of band.items ?? []) {
          const candidate = catalogItemSchema.safeParse(item);
          if (candidate.success && movieTitles.has(normalizeTvingMovieTitle(candidate.data.title))) {
            contentIds.add(candidate.data.code);
          }
        }
      }
    }
  }
  return [...contentIds].slice(0, 4);
}

async function checkTvingPurchase(movie: MovieDetail, contentId: string): Promise<WatchProvider | null> {
  const url = `${TVING_ORIGIN}/contents/${contentId}`;
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    return null;
  }
  const titlePage = titlePageSchema.safeParse(readTvingPageProps(await response.text()));
  if (!titlePage.success) {
    return null;
  }
  const { contentInfo: title, programCode, contentResultCtaText } = titlePage.data;
  const titleMatches = [movie.title, movie.originalTitle].some((movieTitle) =>
    normalizeTvingMovieTitle(movieTitle) === normalizeTvingMovieTitle(title.title),
  );
  const runtimeMatches = movie.runtime !== null &&
    Math.abs(title.duration / 60 - movie.runtime) <= MAX_RUNTIME_DIFFERENCE_MINUTES;
  if (programCode !== contentId || title.code !== contentId || title.product_year !== movie.year ||
      !titleMatches || !runtimeMatches || contentResultCtaText !== "로그인하고 구매하기") {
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

export async function readTvingPointShopPurchase(movieId: number): Promise<WatchProvider | null> {
  const movie = await getMovie(movieId);
  if (!movie.year || !movie.runtime) {
    return null;
  }
  const contentIds = await findTvingPointShopMovieIds(movie);
  const purchases = await Promise.all(contentIds.map(
    (contentId) => checkTvingPurchase(movie, contentId).catch(() => null),
  ));
  return purchases.find((purchase) => purchase !== null) ?? null;
}
