import "server-only";
import { randomUUID } from "node:crypto";
import { getDatabasePool, type DatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import { initialProfileName } from "@/lib/profile-name";
import type { TierList, TierListContent } from "@/types/tier-list";
const TIER_LIST_SELECT_COLUMNS = `l.id, l.owner_id AS "ownerId", p.display_name AS "ownerName", l.title, l.visibility, l.ranks, l.items, l.revision, l.updated_at::text AS "updatedAt"`;
const CAN_VIEW_TIER_LIST_SQL = `(l.owner_id = $2 OR l.visibility = 'public' OR (l.visibility = 'friends' AND EXISTS (
  SELECT 1 FROM scenelog.friendships f WHERE f.status = 'accepted' AND
  ((f.requester_id = $2 AND f.recipient_id = l.owner_id) OR (f.recipient_id = $2 AND f.requester_id = l.owner_id)))))`;
export function createTierListRepository(getPool: () => DatabasePool = getDatabasePool) {
  async function runTierListTransaction<T>(
    operation: (client: DatabaseClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await inTransaction(getPool(), operation);
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError(
        503,
        "LIST_UNAVAILABLE",
        "티어리스트를 저장하거나 불러오지 못했어요. 다시 시도해 주세요.",
      );
    }
  }
  async function read(client: DatabaseClient, id: string, viewerId: string | null) {
    const {
      rows: [list],
    } = await client.query<TierList>(
      `SELECT ${TIER_LIST_SELECT_COLUMNS} FROM scenelog.tier_lists l JOIN scenelog.profiles p ON p.user_id = l.owner_id WHERE l.id = $1 AND ${CAN_VIEW_TIER_LIST_SQL}`,
      [id, viewerId],
    );
    if (!list) {
      throw new ApiError(
        404,
        "LIST_NOT_FOUND",
        "티어리스트가 없거나 볼 수 있는 권한이 없어요. 친구 공개 티어리스트는 로그인 후 확인해 주세요.",
      );
    }
    return list;
  }
  return {
    mine: (userId: string) =>
      runTierListTransaction(
        async (client) =>
          (
            await client.query<TierList>(
              `SELECT ${TIER_LIST_SELECT_COLUMNS} FROM scenelog.tier_lists l JOIN scenelog.profiles p ON p.user_id = l.owner_id WHERE l.owner_id = $1 ORDER BY l.updated_at DESC, l.id`,
              [userId],
            )
          ).rows,
      ),
    read: (id: string, viewerId: string | null) =>
      runTierListTransaction((client) => read(client, id, viewerId)),
    create: (userId: string, content: TierListContent) =>
      runTierListTransaction(async (client) => {
        await client.query(
          "INSERT INTO scenelog.profiles(user_id, display_name) VALUES ($1,$2) ON CONFLICT DO NOTHING",
          [userId, initialProfileName(userId, undefined)],
        );
        const id = randomUUID();
        await client.query(
          "INSERT INTO scenelog.tier_lists(id, owner_id, title, visibility, ranks, items) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb)",
          [
            id,
            userId,
            content.title,
            content.visibility,
            JSON.stringify(content.ranks),
            JSON.stringify(content.items),
          ],
        );
        return read(client, id, userId);
      }),
    update: (userId: string, id: string, content: TierListContent, revision: number) =>
      runTierListTransaction(async (client) => {
        const { rows } = await client.query(
          "UPDATE scenelog.tier_lists SET title=$3, visibility=$4, ranks=$5::jsonb, items=$6::jsonb, revision=revision+1, updated_at=now() WHERE id=$1 AND owner_id=$2 AND revision=$7 RETURNING id",
          [
            id,
            userId,
            content.title,
            content.visibility,
            JSON.stringify(content.ranks),
            JSON.stringify(content.items),
            revision,
          ],
        );
        if (!rows.length) {
          throw new ApiError(
            409,
            "LIST_CONFLICT",
            "티어리스트가 변경되었거나 수정 권한이 없어요. 내 티어리스트에서 다시 열어 주세요.",
          );
        }
        return read(client, id, userId);
      }),
    remove: (userId: string, id: string, revision: number) =>
      runTierListTransaction(async (client) => {
        const { rows } = await client.query(
          "DELETE FROM scenelog.tier_lists WHERE id=$1 AND owner_id=$2 AND revision=$3 RETURNING id",
          [id, userId, revision],
        );
        if (!rows.length) {
          throw new ApiError(
            409,
            "LIST_CONFLICT",
            "티어리스트가 변경되었거나 삭제 권한이 없어요. 내 티어리스트에서 다시 열어 주세요.",
          );
        }
      }),
  };
}
