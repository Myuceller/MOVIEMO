import "server-only";
import type { DatabaseClient } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";

/**
 * Takes someone out of the group, or cancels their invitation. Their poll votes go with the
 * membership. Lists they shared are withdrawn so the group can no longer open them; films they
 * recommended or watched with the group stay. Returns false when they were not in the group.
 */
export async function deleteGroupMembership(client: DatabaseClient, groupId: string, memberId: string) {
  const removed = await client.query(
    "DELETE FROM scenelog.group_members WHERE group_id = $1 AND user_id = $2 RETURNING user_id",
    [groupId, memberId],
  );
  if (!removed.rows.length) return false;

  await client.query(
    "DELETE FROM scenelog.group_shares WHERE group_id = $1 AND author_id = $2 AND list_id IS NOT NULL",
    [groupId, memberId],
  );
  return true;
}

export async function requireNotGroupOwner(client: DatabaseClient, groupId: string, userId: string) {
  const owned = await client.query(
    "SELECT 1 FROM scenelog.friend_groups WHERE id = $1 AND owner_id = $2",
    [groupId, userId],
  );
  if (owned.rows.length) {
    throw new ApiError(409, "OWNER_CANNOT_LEAVE", "방장은 그룹에서 빠질 수 없어요.");
  }
}
