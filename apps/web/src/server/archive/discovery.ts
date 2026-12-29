import "server-only";
import { getTranslator } from "@moviemo/i18n";
import { localizeTasteCards } from "@/lib/taste-labels";
import { movies as sampleCatalog } from "@/data/movies";
import { mergeMovieCatalog, normalizeMovie } from "@/lib/archive-movies";
import { buildDiscoveryHero } from "@/lib/discovery-hero";
import { getLatestLogsByMovie, getTodayInSeoul } from "@/lib/scene-model";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";
import { errorResponse } from "@/server/http/errors";
import { ServerTiming } from "@/server/http/server-timing";
import { emptyArchive, type ArchiveResponse } from "@/types/archive";
import { WATCHED_MOVIES_PER_PAGE, type DiscoveryOverview } from "@/types/discovery";
import { getDiscoveryCache } from "./discovery-cache";
import { readDiscoveryProjection } from "./discovery-projection";

const sampleMovies = sampleCatalog.map(normalizeMovie);

export function buildDiscoveryOverview(
  userId: string,
  snapshot: ArchiveResponse & { reviewCount?: number },
  today = getTodayInSeoul(),
): DiscoveryOverview {
  const { archive, revision } = snapshot;
  const movies = mergeMovieCatalog(sampleMovies, archive.catalog);
  const logs = archive.logs.map(log => ({ ...log, userId }));
  const latestLogs = getLatestLogsByMovie(logs, userId);
  const watchedIds = new Set(latestLogs.map(log => log.movieId));
  const { hero } = buildDiscoveryHero(movies, logs, latestLogs, userId, today);
  const firstWatchedMovies = movies
    .filter(movie => watchedIds.has(movie.id))
    .slice(0, WATCHED_MOVIES_PER_PAGE)
    .map(movie => ({ ...movie, description: "", detailLoaded: false }));

  return {
    revision,
    watchedRatings: latestLogs.map(log => [log.movieId, log.rating]),
    watchlistIds: archive.watchlist,
    reviewCount: snapshot.reviewCount ?? logs.filter(log => log.review.trim().length > 0).length,
    hero,
    firstWatchedMovies,
  };
}

export async function readDiscoveryOverview(
  userId: string,
  timing: ServerTiming,
  pool: DatabasePool = getDatabasePool(),
): Promise<DiscoveryOverview> {
  const today = getTodayInSeoul();
  const cache = getDiscoveryCache(pool);
  const cached = cache.get(userId, today);
  const client = await timing.measure("db_connect", () => pool.connect());
  let projection;
  try {
    if (cached) {
      const { rows: [owner] } = await timing.measure("db_query", () => client.query<{
        revision: number; updatedAt: string;
      }>(
        `SELECT revision::float8 AS revision, updated_at::text AS "updatedAt"
         FROM moviemo.archive_owners WHERE user_id = $1`,
        [userId],
      ));
      if (!owner) {
        cache.delete(userId);
        return buildDiscoveryOverview(userId, { revision: 0, archive: emptyArchive() }, today);
      }
      if (owner.revision === cached.revision && owner.updatedAt === cached.updatedAt) {
        return JSON.parse(cached.json.toString("utf8")) as DiscoveryOverview;
      }
    }
    projection = await readDiscoveryProjection(client, userId, timing, today);
  } finally {
    client.release();
  }

  if (!projection) return buildDiscoveryOverview(userId, { revision: 0, archive: emptyArchive() }, today);
  const overview = buildDiscoveryOverview(userId, projection.snapshot, today);
  cache.save(userId, today, projection.updatedAt, overview);
  return overview;
}

type Dependencies = {
  authenticate: (request: Request) => Promise<{ id: string }>;
  read: (userId: string, timing: ServerTiming) => Promise<DiscoveryOverview>;
};

// 앱은 언어를 전환해도 전체 관람 기록을 다시 내려받지 않는다.
// 상세 분석 대신 카드 순서와 일치하는 ID만 보내고 원본 캐시는 그대로 둔다.
function buildMobilePreview(overview: DiscoveryOverview) {
  const { hero } = overview;
  const { cards: englishCards } = localizeTasteCards(hero, "en", getTranslator("en"));
  return {
    ...overview,
    hero: {
      ...hero,
      englishCards,
      insights: hero.insights?.map(({ id }) => ({ id })),
    },
  };
}

export function createDiscoveryHandler({ authenticate, read }: Dependencies) {
  return async (request: Request) => {
    const timing = new ServerTiming();
    try {
      const user = await timing.measure("auth", () => authenticate(request));
      const overview = await timing.measure("archive", () => read(user.id, timing));
      const isPreview = new URL(request.url).searchParams.get("view") === "preview";
      const payload = isPreview ? buildMobilePreview(overview) : overview;
      const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
      return timing.finish(timing.measureSync("serialize", () => Response.json(payload, { headers })));
    } catch (error) {
      return timing.finish(errorResponse(error));
    }
  };
}
