import "server-only";

import { z } from "zod";

const WATCHMODE_SNAPSHOT_MS = 24 * 60 * 60 * 1_000;
const WATCHMODE_RETRY_MS = 2 * 60 * 1_000;
const WATCHMODE_TIMEOUT_MS = 2_500;
// TMDB ID 조회는 2크레딧입니다. 무료 플랜의 월 2,500크레딧에 여유를 남깁니다.
const WATCHMODE_DAILY_TITLE_LIMIT = 36;

const sourceSchema = z.object({
  source_id: z.number().int().positive().max(2_147_483_647),
  region: z.literal("KR"),
  name: z.string().trim().min(1),
  type: z.enum(["sub", "rent", "buy", "free"]),
  web_url: z.string().nullish(),
  price: z.number().nullish(),
  currency: z.string().nullish(),
});

export type KoreanWatchmodeSource = z.infer<typeof sourceSchema>;

interface WatchmodeSnapshot {
  sources: KoreanWatchmodeSource[];
  expiresAtMs: number;
}

interface WatchmodeLookup {
  expiresAtMs: number;
  pending: Promise<WatchmodeSnapshot | null>;
}

const lookupsByMovieId = new Map<number, WatchmodeLookup>();
let cachedApiKey = "";
let lookupDay = -1;
let dailyLookupCount = 0;

async function fetchWatchmodeSources(movieId: number, apiKey: string) {
  const url = new URL(`https://api.watchmode.com/v1/title/movie-${movieId}/sources/`);
  url.searchParams.set("regions", "KR");
  const response = await fetch(url, {
    headers: { Accept: "application/json", "X-API-Key": apiKey },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(WATCHMODE_TIMEOUT_MS),
  });
  if (!response.ok) {
    return null;
  }
  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) {
    return null;
  }

  const sources: KoreanWatchmodeSource[] = [];
  for (const row of payload) {
    const source = sourceSchema.safeParse(row);
    if (source.success) {
      sources.push(source.data);
    }
  }
  return sources;
}

export async function readWatchmodeKoreanSources(
  movieId: number,
  readTime = Date.now,
): Promise<WatchmodeSnapshot | null> {
  const apiKey = process.env.WATCHMODE_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  if (cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    lookupsByMovieId.clear();
    lookupDay = -1;
  }
  const nowMs = readTime();
  const today = Math.floor(nowMs / WATCHMODE_SNAPSHOT_MS);
  if (today !== lookupDay) {
    lookupDay = today;
    dailyLookupCount = 0;
    for (const [cachedMovieId, lookup] of lookupsByMovieId) {
      if (lookup.expiresAtMs <= nowMs) {
        lookupsByMovieId.delete(cachedMovieId);
      }
    }
  }

  const cached = lookupsByMovieId.get(movieId);
  if (cached && cached.expiresAtMs > nowMs) {
    return cached.pending;
  }
  if (dailyLookupCount >= WATCHMODE_DAILY_TITLE_LIMIT) {
    return null;
  }
  dailyLookupCount += 1;

  const lookup: WatchmodeLookup = {
    expiresAtMs: nowMs + WATCHMODE_SNAPSHOT_MS,
    pending: fetchWatchmodeSources(movieId, apiKey).catch(() => null).then((sources) => {
      if (sources === null) {
        lookup.expiresAtMs = readTime() + WATCHMODE_RETRY_MS;
        return null;
      }
      return { sources, expiresAtMs: lookup.expiresAtMs };
    }),
  };
  lookupsByMovieId.set(movieId, lookup);
  return lookup.pending;
}
