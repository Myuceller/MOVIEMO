import "server-only";
import type { DatabaseClient } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";

export interface WatcherRow {
  shareId: string;
  id: string;
  name: string;
  avatarPath: string | null;
}

export async function readShareWatchers(client: DatabaseClient, groupId: string) {
  const watchers = await client.query<WatcherRow>(
    `SELECT w.share_id AS "shareId", p.user_id AS id, p.display_name AS name, p.avatar_path AS "avatarPath"
    FROM scenelog.group_share_watchers w
    JOIN scenelog.group_shares s ON s.id = w.share_id
    JOIN scenelog.profiles p ON p.user_id = w.user_id
    LEFT JOIN scenelog.group_members m ON m.group_id = s.group_id AND m.user_id = w.user_id
    WHERE s.group_id = $1
    ORDER BY m.created_at NULLS LAST, p.display_name, p.user_id`,
    [groupId],
  );
  return watchers.rows;
}

/**
 * Replaces who watched one of the group's watched films. Only current members can be added;
 * someone already recorded stays selectable after leaving.
 */
export async function saveShareWatchers(
  client: DatabaseClient,
  groupId: string,
  shareId: string,
  watcherIds: string[],
) {
  const share = await client.query(
    `SELECT 1 FROM scenelog.group_shares
    WHERE id = $1 AND group_id = $2 AND movie_category = 'watched' FOR UPDATE`,
    [shareId, groupId],
  );
  if (!share.rows.length) {
    throw new ApiError(404, "SHARE_NOT_FOUND", "함께 본 기록을 찾을 수 없어요.");
  }

  const allowed = await client.query<{ id: string }>(
    `SELECT user_id AS id FROM scenelog.group_members WHERE group_id = $1 AND status = 'member'
    UNION SELECT user_id FROM scenelog.group_share_watchers WHERE share_id = $2`,
    [groupId, shareId],
  );
  const allowedIds = new Set(allowed.rows.map((row) => row.id));
  if (watcherIds.some((watcherId) => !allowedIds.has(watcherId))) {
    throw new ApiError(400, "NOT_GROUP_MEMBER", "그룹 멤버만 선택할 수 있어요.");
  }

  await client.query("DELETE FROM scenelog.group_share_watchers WHERE share_id = $1", [shareId]);
  for (const watcherId of watcherIds) {
    await client.query(
      "INSERT INTO scenelog.group_share_watchers(share_id, user_id) VALUES ($1, $2)",
      [shareId, watcherId],
    );
  }
}
