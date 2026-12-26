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
    FROM moviemo.group_share_watchers w
    JOIN moviemo.group_shares s ON s.id = w.share_id
    JOIN moviemo.profiles p ON p.user_id = w.user_id
    LEFT JOIN moviemo.group_members m ON m.group_id = s.group_id AND m.user_id = w.user_id
    WHERE s.group_id = $1
    ORDER BY m.created_at NULLS LAST, p.display_name, p.user_id`,
    [groupId],
  );
  return watchers.rows;
}

// 명단 편집과 본인 제외가 같은 기록에서 동시에 처리되지 않도록 먼저 기록을 잠근다.
async function lockWatchedShare(client: DatabaseClient, groupId: string, shareId: string) {
  const { rows: [share] } = await client.query<{ authorId: string }>(
    `SELECT author_id AS "authorId" FROM moviemo.group_shares
    WHERE id = $1 AND group_id = $2 AND movie_category = 'watched' FOR UPDATE`,
    [shareId, groupId],
  );
  if (!share) {
    throw new ApiError(404, "SHARE_NOT_FOUND", "함께 본 기록을 찾을 수 없어요.");
  }
  return share;
}

export async function removeSelfFromWatchers(
  client: DatabaseClient,
  groupId: string,
  shareId: string,
  userId: string,
) {
  await lockWatchedShare(client, groupId, shareId);
  await client.query(
    "DELETE FROM moviemo.group_share_watchers WHERE share_id = $1 AND user_id = $2",
    [shareId, userId],
  );
}

export async function saveShareWatchers(
  client: DatabaseClient,
  groupId: string,
  shareId: string,
  watcherIds: string[],
  userId: string,
  expectedWatcherIds: string[] = [],
) {
  const share = await lockWatchedShare(client, groupId, shareId);
  if (share.authorId !== userId) {
    throw new ApiError(403, "NOT_SHARE_AUTHOR", "기록을 남긴 사람만 명단을 수정할 수 있어요.");
  }

  // 작성자가 편집을 시작한 뒤 스스로 빠진 사람을 이전 명단으로 복구하지 않는다.
  const current = await client.query<{ id: string }>(
    "SELECT user_id AS id FROM moviemo.group_share_watchers WHERE share_id = $1",
    [shareId],
  );
  const currentIds = new Set(current.rows.map((watcher) => watcher.id));
  if (currentIds.size !== expectedWatcherIds.length || expectedWatcherIds.some((id) => !currentIds.has(id))) {
    throw new ApiError(
      409,
      "WATCHERS_CHANGED",
      "함께 본 사람이 바뀌었어요. 새로고침 후 명단을 다시 확인해 주세요.",
    );
  }

  // 그룹을 떠난 사람은 이미 기록된 경우에만 남겨 둘 수 있다.
  const addedIds = watcherIds.filter((id) => !currentIds.has(id));
  if (addedIds.length) {
    const members = await client.query(
      `SELECT user_id FROM moviemo.group_members
       WHERE group_id = $1 AND status = 'member' AND user_id = ANY($2::text[])
         AND NOT moviemo.members_blocked($3, user_id) FOR KEY SHARE`,
      [groupId, addedIds, userId],
    );
    if (members.rows.length !== addedIds.length) {
      throw new ApiError(400, "NOT_GROUP_MEMBER", "함께 본 사람으로 선택할 수 없는 회원이 있어요.");
    }
    await client.query(
      `INSERT INTO moviemo.group_share_watchers(share_id, user_id)
       SELECT $1, unnest($2::text[])`,
      [shareId, addedIds],
    );
  }
  await client.query(
    "DELETE FROM moviemo.group_share_watchers WHERE share_id = $1 AND user_id <> ALL($2::text[])",
    [shareId, watcherIds],
  );
}
