import "server-only";
import { findCreatedBoard, type CreationRequest } from "@/server/film-lists/creation";
import { randomUUID } from "node:crypto";
import { getDatabasePool, type DatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import { initialProfileName } from "@/lib/profile-name";
import { ratingToTier, type Tier } from "@/lib/scene-model";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { TierList, TierListContent, TierListItem, TierListSummary } from "@/types/tier-list";

const TIER_LIST_SELECT_COLUMNS = `l.id, l.owner_id AS "ownerId", p.display_name AS "ownerName", l.is_default AS "isDefault", l.title, l.visibility, l.ranks, l.items, l.revision, l.updated_at::text AS "updatedAt"`;
const CAN_VIEW_TIER_LIST_SQL = `NOT moviemo.members_blocked($2, l.owner_id)
  AND (l.owner_id = $2 OR l.visibility = 'public' OR (l.visibility = 'friends' AND EXISTS (
  SELECT 1 FROM moviemo.friendships f WHERE f.status = 'accepted' AND
  ((f.requester_id = $2 AND f.recipient_id = l.owner_id) OR (f.recipient_id = $2 AND f.requester_id = l.owner_id)))))`;

const listConflict = () => new ApiError(409, "LIST_CONFLICT", "티어리스트가 변경되었거나 수정 권한이 없어요. 내 티어리스트에서 다시 열어 주세요.");
const listNotFound = () => new ApiError(404, "LIST_NOT_FOUND", "티어리스트가 없거나 볼 수 있는 권한이 없어요. 친구 공개 티어리스트는 로그인 후 확인해 주세요.");

type LockedDefaultList = Pick<TierList, "id" | "ownerId" | "items" | "ranks"> & {
  seenMovieIds: string[];
};
type ListSyncUpdate = Pick<TierList, "items" | "revision" | "updatedAt">;
type RatedMovie = { movie: ArchiveMovie; ratingTenths: number | null; tier: Tier | null };

// Both the read-only check and the locked sync use the same latest-record and eligibility rules.
function unseenRatedMoviesSql(ownerIdSql: string, seenMovieIdsSql: string) {
  return `FROM (
    SELECT DISTINCT ON (logs.movie_id) logs.movie_id, logs.rating_tenths, logs.tier
    FROM moviemo.viewing_logs logs
    WHERE logs.user_id = ${ownerIdSql} AND NOT EXISTS (
      SELECT 1 FROM (${seenMovieIdsSql}) AS seen(movie_id) WHERE seen.movie_id = logs.movie_id
    )
    ORDER BY logs.movie_id, logs.created_at DESC, logs.position DESC
  ) latest
  JOIN moviemo.archive_movies m ON m.user_id = ${ownerIdSql} AND m.movie_id = latest.movie_id
  WHERE latest.rating_tenths IS NOT NULL OR latest.tier IS NOT NULL`;
}

export function createTierListRepository(getPool: () => DatabasePool = getDatabasePool) {
  async function runTierListTransaction<T>(operation: (client: DatabaseClient) => Promise<T>): Promise<T> {
    try {
      return await inTransaction(getPool(), operation);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "LIST_UNAVAILABLE", "티어리스트를 저장하거나 불러오지 못했어요. 다시 시도해 주세요.");
    }
  }

  // Callers lock the default row before syncing so concurrent reads cannot append the same film twice.
  async function syncDefaultList(client: DatabaseClient, defaultList: LockedDefaultList): Promise<ListSyncUpdate | null> {
    const seenIds = new Set([...defaultList.seenMovieIds, ...defaultList.items.map((item) => item.movie.id)]);
    const { rows: ratedMovies } = await client.query<RatedMovie>(
      `SELECT m.metadata AS movie, latest.rating_tenths AS "ratingTenths", latest.tier
       ${unseenRatedMoviesSql("$1", "SELECT unnest($2::text[])")}
       ORDER BY m.position`,
      [defaultList.ownerId, [...seenIds]],
    );
    if (!ratedMovies.length) return null;

    const availableRankIds = new Set(defaultList.ranks.map((rank) => rank.id));
    const newItems: TierListItem[] = ratedMovies.map(({ movie, ratingTenths, tier }) => {
      const rankId = tier ?? ratingToTier(ratingTenths === null ? null : ratingTenths / 10);
      return { movie, rankId: availableRankIds.has(rankId) ? rankId : null };
    });
    const items = [...defaultList.items, ...newItems];
    const { rows: [updated] } = await client.query<Omit<ListSyncUpdate, "items">>(
      `UPDATE moviemo.tier_lists SET items = $2::jsonb, seen_movie_ids = $3::jsonb,
       revision = revision + 1, updated_at = now() WHERE id = $1
       RETURNING revision, updated_at::text AS "updatedAt"`,
      [defaultList.id, JSON.stringify(items), JSON.stringify([...seenIds, ...newItems.map(({ movie }) => movie.id)])],
    );
    return { ...updated, items };
  }

  async function readLockedTierList(client: DatabaseClient, id: string, viewerId: string | null) {
    const { rows: [lockedList] } = await client.query<TierList & Pick<LockedDefaultList, "seenMovieIds">>(
      `SELECT ${TIER_LIST_SELECT_COLUMNS}, l.seen_movie_ids AS "seenMovieIds"
       FROM moviemo.tier_lists l JOIN moviemo.profiles p ON p.user_id = l.owner_id
       WHERE l.id = $1 AND ${CAN_VIEW_TIER_LIST_SQL} FOR UPDATE OF l`,
      [id, viewerId],
    );
    if (!lockedList) throw listNotFound();
    const { seenMovieIds, ...list } = lockedList;
    if (!list.isDefault) return list;
    const syncUpdate = await syncDefaultList(client, { ...list, seenMovieIds });
    if (viewerId === list.ownerId) return syncUpdate ? { ...list, ...syncUpdate } : list;

    // A friend's access can change while we sync, since the list lock doesn't cover friendships.
    const { rows: [updated] } = await client.query<TierList>(
      `SELECT ${TIER_LIST_SELECT_COLUMNS} FROM moviemo.tier_lists l JOIN moviemo.profiles p ON p.user_id = l.owner_id WHERE l.id = $1 AND ${CAN_VIEW_TIER_LIST_SQL}`,
      [id, viewerId],
    );
    if (!updated) throw listNotFound();
    return updated;
  }

  async function readTierListSnapshot(id: string, viewerId: string | null) {
    try {
      const client = await getPool().connect();
      try {
        const { rows: [snapshot] } = await client.query<TierList & { needsSync: boolean }>(
          `SELECT ${TIER_LIST_SELECT_COLUMNS},
                  CASE WHEN l.is_default THEN EXISTS (
                    SELECT 1 ${unseenRatedMoviesSql("l.owner_id", `
                      SELECT jsonb_array_elements_text(l.seen_movie_ids)
                      UNION ALL
                      SELECT item->'movie'->>'id' FROM jsonb_array_elements(l.items) AS current_items(item)
                    `)}
                  ) ELSE false END AS "needsSync"
           FROM moviemo.tier_lists l JOIN moviemo.profiles p ON p.user_id = l.owner_id
           WHERE l.id = $1 AND ${CAN_VIEW_TIER_LIST_SQL}`,
          [id, viewerId],
        );
        if (!snapshot) throw listNotFound();
        return snapshot;
      } finally {
        client.release();
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "LIST_UNAVAILABLE", "티어리스트를 불러오지 못했어요. 다시 시도해 주세요.");
    }
  }

  async function ensureProfile(client: DatabaseClient, userId: string) {
    await client.query("INSERT INTO moviemo.profiles(user_id, display_name) VALUES ($1,$2) ON CONFLICT DO NOTHING", [userId, initialProfileName(userId, undefined)]);
  }

  return {
    async listOwnSummaries(userId: string): Promise<TierListSummary[]> {
      try {
        const client = await getPool().connect();
        try {
          const { rows } = await client.query<TierListSummary>(
            `SELECT id, is_default AS "isDefault", title, visibility, ranks, revision,
                    jsonb_array_length(items) AS "movieCount"
             FROM moviemo.tier_lists
             WHERE owner_id = $1
             ORDER BY updated_at DESC, id`,
            [userId],
          );
          return rows;
        } finally {
          client.release();
        }
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(503, "LIST_UNAVAILABLE", "티어리스트를 불러오지 못했어요. 다시 시도해 주세요.");
      }
    },
    mine: (userId: string) => runTierListTransaction(async (client) => {
      const { rows: [defaultList] } = await client.query<LockedDefaultList>(
        `SELECT id, owner_id AS "ownerId", items, ranks, seen_movie_ids AS "seenMovieIds"
         FROM moviemo.tier_lists WHERE owner_id = $1 AND is_default FOR UPDATE`,
        [userId],
      );
      if (defaultList) await syncDefaultList(client, defaultList);
      return (await client.query<TierList>(
        `SELECT ${TIER_LIST_SELECT_COLUMNS} FROM moviemo.tier_lists l JOIN moviemo.profiles p ON p.user_id = l.owner_id WHERE l.owner_id = $1 ORDER BY l.updated_at DESC, l.id`,
        [userId],
      )).rows;
    }),
    async read(id: string, viewerId: string | null): Promise<TierList> {
      const { needsSync, ...list } = await readTierListSnapshot(id, viewerId);
      if (!needsSync) return list;

      // The preliminary snapshot may be out of date, so sync against the newly locked row.
      return runTierListTransaction((client) => readLockedTierList(client, id, viewerId));
    },
    create: (userId: string, content: TierListContent, creation?: CreationRequest) => runTierListTransaction(async (client) => {
      await ensureProfile(client, userId);
      const existingId = await findCreatedBoard(client, "tier-lists", userId, creation);
      if (existingId) return readLockedTierList(client, existingId, userId);
      const id = randomUUID();
      await client.query(
        "INSERT INTO moviemo.tier_lists(id, owner_id, title, visibility, ranks, items, creation_key, creation_hash) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8)",
        [id, userId, content.title, content.visibility, JSON.stringify(content.ranks), JSON.stringify(content.items), creation?.key ?? null, creation?.hash ?? null],
      );
      return readLockedTierList(client, id, userId);
    }),
    createDefault: (userId: string, content: TierListContent, creation?: CreationRequest) => runTierListTransaction(async (client) => {
      await ensureProfile(client, userId);
      const existingId = await findCreatedBoard(client, "tier-lists", userId, creation);
      if (existingId) return readLockedTierList(client, existingId, userId);
      await client.query(
        `INSERT INTO moviemo.tier_lists(id, owner_id, is_default, title, visibility, ranks, items, seen_movie_ids, creation_key, creation_hash)
         VALUES ($1,$2,true,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9)
         ON CONFLICT (owner_id) WHERE is_default DO NOTHING`,
        [randomUUID(), userId, content.title, content.visibility, JSON.stringify(content.ranks), JSON.stringify(content.items), JSON.stringify(content.items.map((item) => item.movie.id)), creation?.key ?? null, creation?.hash ?? null],
      );
      const { rows: [defaultList] } = await client.query<{ id: string }>(
        "SELECT id FROM moviemo.tier_lists WHERE owner_id = $1 AND is_default", [userId],
      );
      if (!defaultList) throw new ApiError(503, "LIST_UNAVAILABLE", "기본 티어표를 불러오지 못했어요. 다시 시도해 주세요.");
      return readLockedTierList(client, defaultList.id, userId);
    }),
    update: (userId: string, id: string, content: TierListContent, revision: number) => runTierListTransaction(async (client) => {
      const { rows: [current] } = await client.query<{ isDefault: boolean; items: TierListItem[]; seenMovieIds: string[] }>(
        `SELECT is_default AS "isDefault", items, seen_movie_ids AS "seenMovieIds" FROM moviemo.tier_lists
         WHERE id=$1 AND owner_id=$2 AND revision=$3 FOR UPDATE`, [id, userId, revision],
      );
      if (!current) throw listConflict();
      const seenIds = current.isDefault
        ? [...new Set([...current.seenMovieIds, ...current.items.map((item) => item.movie.id), ...content.items.map((item) => item.movie.id)])]
        : current.seenMovieIds;
      await client.query(
        `UPDATE moviemo.tier_lists SET title=$3, visibility=$4, ranks=$5::jsonb, items=$6::jsonb,
         seen_movie_ids=$7::jsonb, revision=revision+1, updated_at=now() WHERE id=$1 AND owner_id=$2`,
        [id, userId, content.title, content.visibility, JSON.stringify(content.ranks), JSON.stringify(content.items), JSON.stringify(seenIds)],
      );
      return readLockedTierList(client, id, userId);
    }),
    remove: (userId: string, id: string, revision: number) => runTierListTransaction(async (client) => {
      const { rows } = await client.query(
        "DELETE FROM moviemo.tier_lists WHERE id=$1 AND owner_id=$2 AND revision=$3 AND NOT is_default RETURNING id",
        [id, userId, revision],
      );
      if (!rows.length) throw listConflict();
    }),
  };
}
