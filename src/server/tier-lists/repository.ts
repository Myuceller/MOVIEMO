import "server-only";
import { randomUUID } from "node:crypto";
import { getDatabasePool, type DatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import { initialProfileName } from "@/lib/profile-name";
import { ratingToTier, type Tier } from "@/lib/scene-model";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { TierList, TierListContent, TierListItem, TierListRank } from "@/types/tier-list";

const TIER_LIST_SELECT_COLUMNS = `l.id, l.owner_id AS "ownerId", p.display_name AS "ownerName", l.is_default AS "isDefault", l.title, l.visibility, l.ranks, l.items, l.revision, l.updated_at::text AS "updatedAt"`;
const CAN_VIEW_TIER_LIST_SQL = `(l.owner_id = $2 OR l.visibility = 'public' OR (l.visibility = 'friends' AND EXISTS (
  SELECT 1 FROM scenelog.friendships f WHERE f.status = 'accepted' AND
  ((f.requester_id = $2 AND f.recipient_id = l.owner_id) OR (f.recipient_id = $2 AND f.requester_id = l.owner_id)))))`;

const listConflict = () => new ApiError(409, "LIST_CONFLICT", "티어리스트가 변경되었거나 수정 권한이 없어요. 내 티어리스트에서 다시 열어 주세요.");
const listNotFound = () => new ApiError(404, "LIST_NOT_FOUND", "티어리스트가 없거나 볼 수 있는 권한이 없어요. 친구 공개 티어리스트는 로그인 후 확인해 주세요.");

type DefaultListState = {
  items: TierListItem[];
  ranks: TierListRank[];
  seenMovieIds: string[];
};
type RatedMovie = { movie: ArchiveMovie; ratingTenths: number | null; tier: Tier | null };

export function createTierListRepository(getPool: () => DatabasePool = getDatabasePool) {
  async function runTierListTransaction<T>(operation: (client: DatabaseClient) => Promise<T>): Promise<T> {
    try {
      return await inTransaction(getPool(), operation);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "LIST_UNAVAILABLE", "티어리스트를 저장하거나 불러오지 못했어요. 다시 시도해 주세요.");
    }
  }

  // Lock the default row before comparing seen IDs so concurrent readers cannot append the same movie twice.
  async function syncDefaultList(client: DatabaseClient, listId: string, ownerId: string) {
    const { rows: [defaultList] } = await client.query<DefaultListState>(
      `SELECT items, ranks, seen_movie_ids AS "seenMovieIds" FROM scenelog.tier_lists
       WHERE id = $1 AND owner_id = $2 AND is_default FOR UPDATE`,
      [listId, ownerId],
    );
    if (!defaultList) return;
    const { rows: ratedMovies } = await client.query<RatedMovie>(
      `SELECT m.metadata AS movie, latest.rating_tenths AS "ratingTenths", latest.tier
       FROM (
         SELECT DISTINCT ON (movie_id) movie_id, rating_tenths, tier
         FROM scenelog.viewing_logs WHERE user_id = $1
         ORDER BY movie_id, created_at DESC, position DESC
       ) latest
       JOIN scenelog.archive_movies m ON m.user_id = $1 AND m.movie_id = latest.movie_id
       WHERE latest.rating_tenths IS NOT NULL OR latest.tier IS NOT NULL
       ORDER BY m.position`,
      [ownerId],
    );
    const seenIds = new Set([...defaultList.seenMovieIds, ...defaultList.items.map((item) => item.movie.id)]);
    const availableRanks = new Set(defaultList.ranks.map((rank) => rank.id));
    const newItems: TierListItem[] = [];
    for (const { movie, ratingTenths, tier } of ratedMovies) {
      if (seenIds.has(movie.id)) continue;
      seenIds.add(movie.id);
      const rankId = tier ?? ratingToTier(ratingTenths === null ? null : ratingTenths / 10);
      newItems.push({ movie, rankId: availableRanks.has(rankId) ? rankId : null });
    }
    if (!newItems.length) return;
    await client.query(
      `UPDATE scenelog.tier_lists SET items = $2::jsonb, seen_movie_ids = $3::jsonb,
       revision = revision + 1, updated_at = now() WHERE id = $1`,
      [listId, JSON.stringify([...defaultList.items, ...newItems]), JSON.stringify([...seenIds])],
    );
  }

  async function read(client: DatabaseClient, id: string, viewerId: string | null) {
    const { rows: [list] } = await client.query<TierList>(
      `SELECT ${TIER_LIST_SELECT_COLUMNS} FROM scenelog.tier_lists l JOIN scenelog.profiles p ON p.user_id = l.owner_id WHERE l.id = $1 AND ${CAN_VIEW_TIER_LIST_SQL} FOR UPDATE OF l`,
      [id, viewerId],
    );
    if (!list) throw listNotFound();
    if (!list.isDefault) return list;
    await syncDefaultList(client, list.id, list.ownerId);
    const { rows: [updated] } = await client.query<TierList>(
      `SELECT ${TIER_LIST_SELECT_COLUMNS} FROM scenelog.tier_lists l JOIN scenelog.profiles p ON p.user_id = l.owner_id WHERE l.id = $1 AND ${CAN_VIEW_TIER_LIST_SQL}`,
      [id, viewerId],
    );
    if (!updated) throw listNotFound();
    return updated;
  }

  async function ensureProfile(client: DatabaseClient, userId: string) {
    await client.query("INSERT INTO scenelog.profiles(user_id, display_name) VALUES ($1,$2) ON CONFLICT DO NOTHING", [userId, initialProfileName(userId, undefined)]);
  }

  return {
    mine: (userId: string) => runTierListTransaction(async (client) => {
      const { rows: defaults } = await client.query<{ id: string }>(
        "SELECT id FROM scenelog.tier_lists WHERE owner_id = $1 AND is_default", [userId],
      );
      if (defaults[0]) await syncDefaultList(client, defaults[0].id, userId);
      return (await client.query<TierList>(
        `SELECT ${TIER_LIST_SELECT_COLUMNS} FROM scenelog.tier_lists l JOIN scenelog.profiles p ON p.user_id = l.owner_id WHERE l.owner_id = $1 ORDER BY l.updated_at DESC, l.id`,
        [userId],
      )).rows;
    }),
    read: (id: string, viewerId: string | null) => runTierListTransaction((client) => read(client, id, viewerId)),
    create: (userId: string, content: TierListContent) => runTierListTransaction(async (client) => {
      await ensureProfile(client, userId);
      const id = randomUUID();
      await client.query(
        "INSERT INTO scenelog.tier_lists(id, owner_id, title, visibility, ranks, items) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb)",
        [id, userId, content.title, content.visibility, JSON.stringify(content.ranks), JSON.stringify(content.items)],
      );
      return read(client, id, userId);
    }),
    createDefault: (userId: string, content: TierListContent) => runTierListTransaction(async (client) => {
      await ensureProfile(client, userId);
      await client.query(
        `INSERT INTO scenelog.tier_lists(id, owner_id, is_default, title, visibility, ranks, items, seen_movie_ids)
         VALUES ($1,$2,true,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)
         ON CONFLICT (owner_id) WHERE is_default DO NOTHING`,
        [randomUUID(), userId, content.title, content.visibility, JSON.stringify(content.ranks), JSON.stringify(content.items), JSON.stringify(content.items.map((item) => item.movie.id))],
      );
      const { rows: [defaultList] } = await client.query<{ id: string }>(
        "SELECT id FROM scenelog.tier_lists WHERE owner_id = $1 AND is_default", [userId],
      );
      if (!defaultList) throw new ApiError(503, "LIST_UNAVAILABLE", "기본 티어표를 불러오지 못했어요. 다시 시도해 주세요.");
      return read(client, defaultList.id, userId);
    }),
    update: (userId: string, id: string, content: TierListContent, revision: number) => runTierListTransaction(async (client) => {
      const { rows: [current] } = await client.query<{ isDefault: boolean; items: TierListItem[]; seenMovieIds: string[] }>(
        `SELECT is_default AS "isDefault", items, seen_movie_ids AS "seenMovieIds" FROM scenelog.tier_lists
         WHERE id=$1 AND owner_id=$2 AND revision=$3 FOR UPDATE`, [id, userId, revision],
      );
      if (!current) throw listConflict();
      const seenIds = current.isDefault
        ? [...new Set([...current.seenMovieIds, ...current.items.map((item) => item.movie.id), ...content.items.map((item) => item.movie.id)])]
        : current.seenMovieIds;
      await client.query(
        `UPDATE scenelog.tier_lists SET title=$3, visibility=$4, ranks=$5::jsonb, items=$6::jsonb,
         seen_movie_ids=$7::jsonb, revision=revision+1, updated_at=now() WHERE id=$1 AND owner_id=$2`,
        [id, userId, content.title, content.visibility, JSON.stringify(content.ranks), JSON.stringify(content.items), JSON.stringify(seenIds)],
      );
      return read(client, id, userId);
    }),
    remove: (userId: string, id: string, revision: number) => runTierListTransaction(async (client) => {
      const { rows } = await client.query(
        "DELETE FROM scenelog.tier_lists WHERE id=$1 AND owner_id=$2 AND revision=$3 AND NOT is_default RETURNING id",
        [id, userId, revision],
      );
      if (!rows.length) throw listConflict();
    }),
  };
}
