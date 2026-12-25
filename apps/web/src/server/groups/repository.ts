import "server-only";
import { randomUUID } from "node:crypto";
import { getDatabasePool, type DatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { CAN_SHARE_LIST_WITH_GROUP_SQL } from "@/server/film-lists/visibility";
import { ApiError } from "@/server/http/errors";
import { avatarUrl } from "@/server/supabase/storage";
import type { GroupAction, GroupShare } from "@/types/group";
import { INVITATION_FRIENDSHIP, inviteFriends } from "./invitations";
import { deleteGroupMembership, requireNotGroupOwner } from "./members";
import { applyGroupPollAction, readGroupPolls } from "./polls";
import { readShareWatchers, removeSelfFromWatchers, saveShareWatchers } from "./watchers";

function groupNotFound() {
  return new ApiError(404, "GROUP_NOT_FOUND", "그룹을 찾을 수 없거나 접근 권한이 없어요.");
}

export function createGroupRepository(getPool: () => DatabasePool = getDatabasePool) {
  function runGroupTransaction<T>(operation: (client: DatabaseClient) => Promise<T>) {
    return inTransaction(getPool(), operation);
  }

  async function requireGroupMember(client: DatabaseClient, groupId: string, userId: string) {
    const members = await client.query(
      "SELECT 1 FROM moviemo.group_members WHERE group_id=$1 AND user_id=$2 AND status='member'",
      [groupId, userId],
    );
    if (!members.rows.length) {
      throw groupNotFound();
    }
  }

  async function requireGroupOwner(client: DatabaseClient, groupId: string, userId: string) {
    const groups = await client.query(
      "SELECT 1 FROM moviemo.friend_groups WHERE id=$1 AND owner_id=$2",
      [groupId, userId],
    );
    if (!groups.rows.length) {
      throw groupNotFound();
    }
  }

  return {
    overview: (userId: string) =>
      runGroupTransaction(async (client) => {
        const groups = await client.query(
          `SELECT g.id,g.name,g.owner_id AS "ownerId",
        (SELECT count(*)::int FROM moviemo.group_members m WHERE m.group_id=g.id AND m.status='member') AS "memberCount",
        (COALESCE(m.personal_photo,g.default_photo) IS NOT NULL) AS "hasPhoto",
        (m.personal_photo IS NOT NULL) AS "hasPersonalPhoto"
        FROM moviemo.friend_groups g JOIN moviemo.group_members m ON m.group_id=g.id
        WHERE m.user_id=$1 AND m.status='member' ORDER BY g.created_at DESC`,
          [userId],
        );
        const invitations = await client.query(
          `SELECT g.id, g.name, p.display_name AS "inviterName"
           FROM moviemo.group_members invitation
           JOIN moviemo.friend_groups g ON g.id = invitation.group_id
           JOIN moviemo.profiles p ON p.user_id = invitation.invited_by
           WHERE invitation.user_id = $1 AND invitation.status = 'invited'
             AND EXISTS (${INVITATION_FRIENDSHIP})
           ORDER BY invitation.created_at DESC`,
          [userId],
        );
        return { groups: groups.rows, invitations: invitations.rows };
      }),
    detail: (userId: string, groupId: string) =>
      runGroupTransaction(async (client) => {
        await requireGroupMember(client, groupId, userId);
        const groups = await client.query(
          'SELECT g.id,g.name,g.owner_id AS "ownerId",(COALESCE(m.personal_photo,g.default_photo) IS NOT NULL) AS "hasPhoto",(m.personal_photo IS NOT NULL) AS "hasPersonalPhoto" FROM moviemo.friend_groups g JOIN moviemo.group_members m ON m.group_id=g.id WHERE g.id=$1 AND m.user_id=$2',
          [groupId, userId],
        );
        const members = await client.query<{ id: string; name: string; avatarPath: string | null }>(
          `SELECT p.user_id AS id,p.display_name AS name,p.avatar_path AS "avatarPath"
        FROM moviemo.group_members m JOIN moviemo.profiles p ON p.user_id=m.user_id
        WHERE m.group_id=$1 AND m.status='member' ORDER BY m.created_at`,
          [groupId],
        );
        // "watchlist" films were copied into polls; the old rows stay only for older app versions.
        const shares = await client.query<Omit<GroupShare, "createdAt" | "watchers"> & { createdAt: Date }>(
          `SELECT s.id,s.author_id AS "authorId",p.display_name AS "authorName",
        s.movie,s.movie_category AS "movieCategory",s.list_id AS "listId",l.title AS "listTitle",s.note,
        s.created_at AS "createdAt",
        jsonb_array_length(l.items) AS "listItemCount",
        ARRAY(SELECT item->'movie'->>'poster' FROM jsonb_array_elements(l.items) AS item
          WHERE item->'movie'->>'poster' <> '' LIMIT 3) AS "listPosters"
        FROM moviemo.group_shares s JOIN moviemo.profiles p ON p.user_id=s.author_id
        LEFT JOIN moviemo.film_lists l ON l.id = s.list_id AND l.owner_id = s.author_id
        WHERE s.group_id=$1 AND s.movie_category IS DISTINCT FROM 'watchlist'
          AND NOT moviemo.members_blocked($2, s.author_id)
          AND (s.list_id IS NULL OR ${CAN_SHARE_LIST_WITH_GROUP_SQL})
        ORDER BY s.created_at DESC,s.id DESC`,
          [groupId, userId],
        );
        const watchers = await readShareWatchers(client, groupId);
        // Only the owner sees who has not answered yet, and can take the invitation back.
        const pendingInvites = await client.query<{ id: string; name: string; avatarPath: string | null }>(
          `SELECT p.user_id AS id, p.display_name AS name, p.avatar_path AS "avatarPath"
           FROM moviemo.group_members invitation
           JOIN moviemo.profiles p ON p.user_id = invitation.user_id
           JOIN moviemo.friend_groups g ON g.id = invitation.group_id
           WHERE invitation.group_id = $1 AND invitation.status = 'invited' AND g.owner_id = $2
             AND EXISTS (${INVITATION_FRIENDSHIP})
           ORDER BY invitation.created_at`,
          [groupId, userId],
        );
        function toMember({ id, name, avatarPath }: { id: string; name: string; avatarPath: string | null }) {
          return { id, name, avatarUrl: avatarUrl(avatarPath) };
        }
        return {
          group: groups.rows[0],
          members: members.rows.map(toMember),
          pendingInvites: pendingInvites.rows.map(toMember),
          shares: shares.rows.map((share) => ({
            ...share,
            watchers: watchers.filter((watcher) => watcher.shareId === share.id).map(toMember),
          })),
          polls: await readGroupPolls(client, groupId, userId),
        };
      }),
    sharedList: (userId: string, groupId: string, listId: string) =>
      runGroupTransaction(async (client) => {
        await requireGroupMember(client, groupId, userId);
        const lists = await client.query(
          `SELECT l.id,l.owner_id AS "ownerId",p.display_name AS "ownerName",
        l.title,l.description,l.visibility,l.items,l.revision,l.updated_at::text AS "updatedAt"
        FROM moviemo.film_lists l JOIN moviemo.profiles p ON p.user_id=l.owner_id
        JOIN moviemo.group_shares s ON s.list_id = l.id AND s.author_id = l.owner_id
        WHERE s.group_id = $1 AND l.id = $2 AND ${CAN_SHARE_LIST_WITH_GROUP_SQL}
          AND NOT moviemo.members_blocked($3, l.owner_id)`,
          [groupId, listId, userId],
        );
        if (!lists.rows.length) {
          throw groupNotFound();
        }
        return lists.rows[0];
      }),
    readPhoto: (userId: string, groupId: string) =>
      runGroupTransaction(async (client) => {
        await requireGroupMember(client, groupId, userId);
        const photo = await client.query<{ photo: Buffer | null }>(
          "SELECT COALESCE(m.personal_photo,g.default_photo) AS photo FROM moviemo.friend_groups g JOIN moviemo.group_members m ON m.group_id=g.id WHERE g.id=$1 AND m.user_id=$2", [groupId, userId],
        );
        if (!photo.rows[0]?.photo) throw groupNotFound();
        return photo.rows[0].photo;
      }),
    applyAction: (userId: string, action: GroupAction, normalizedPhoto?: Buffer | null) =>
      runGroupTransaction(async (client) => {
        if (action.action === "create") {
          const groupId = randomUUID();
          await client.query(
            "INSERT INTO moviemo.friend_groups(id,name,owner_id,default_photo) VALUES($1,$2,$3,$4)",
            [groupId, action.name, userId, normalizedPhoto ?? null],
          );
          await client.query(
            "INSERT INTO moviemo.group_members(group_id,user_id,status,invited_by) VALUES($1,$2,'member',$2)",
            [groupId, userId],
          );
          await inviteFriends(client, groupId, userId, action.invitees);
          return { id: groupId };
        }
        if (action.action === "invite") {
          await requireGroupOwner(client, action.groupId, userId);
          await inviteFriends(client, action.groupId, userId, action.invitees);
          return { ok: true };
        }
        if (action.action === "accept" || action.action === "decline") {
          const respondToInvitation = action.action === "accept"
            ? "UPDATE moviemo.group_members AS invitation SET status = 'member'"
            : "DELETE FROM moviemo.group_members AS invitation";
          const invitations = await client.query(
            `${respondToInvitation}
             WHERE invitation.group_id = $1 AND invitation.user_id = $2
               AND invitation.status = 'invited'
               AND EXISTS (${INVITATION_FRIENDSHIP} FOR SHARE)
             RETURNING group_id`,
            [action.groupId, userId],
          );
          if (!invitations.rows.length) {
            throw groupNotFound();
          }
          return { ok: true };
        }
        if (action.action === "removeMember") {
          await requireGroupOwner(client, action.groupId, userId);
          await requireNotGroupOwner(client, action.groupId, action.memberId);
          if (!await deleteGroupMembership(client, action.groupId, action.memberId)) {
            throw new ApiError(404, "MEMBER_NOT_FOUND", "이미 그룹에 없는 사람이에요.");
          }
          return { ok: true };
        }
        await requireGroupMember(client, action.groupId, userId);
        if (action.action === "leaveGroup") {
          await requireNotGroupOwner(client, action.groupId, userId);
          await deleteGroupMembership(client, action.groupId, userId);
          return { ok: true };
        }
        if (action.action === "setShareWatchers") {
          await saveShareWatchers(
            client,
            action.groupId,
            action.shareId,
            action.watcherIds,
            userId,
            action.expectedWatcherIds,
          );
          return { ok: true };
        }
        if (action.action === "removeSelfFromWatchers") {
          await removeSelfFromWatchers(client, action.groupId, action.shareId, userId);
          return { ok: true };
        }
        if (action.action === "setPersonalPhoto") {
          await client.query("UPDATE moviemo.group_members SET personal_photo=$3 WHERE group_id=$1 AND user_id=$2 AND status='member'", [action.groupId, userId, normalizedPhoto ?? null]);
          return { ok: true };
        }
        if ("pollId" in action || action.action === "createPoll") {
          return applyGroupPollAction(client, userId, action);
        }
        if (action.action === "movie") {
          const shareId = randomUUID();
          await client.query(
            `INSERT INTO moviemo.group_shares(id,group_id,author_id,movie,note,movie_category)
          VALUES($1,$2,$3,$4::jsonb,$5,$6)`,
            [
              shareId,
              action.groupId,
              userId,
              JSON.stringify(action.movie),
              action.note,
              action.category,
            ],
          );
          if (action.category === "watched") {
            const watcherIds = action.watcherIds ?? [userId];
            await saveShareWatchers(client, action.groupId, shareId, watcherIds, userId);
          }
        }
        if (action.action === "list") {
          // 공유 등록 도중 소유자가 비공개로 전환하면 두 트랜잭션을 순서대로 처리한다.
          const { rows: [ownedList] } = await client.query<{ canShare: boolean }>(
            `SELECT ${CAN_SHARE_LIST_WITH_GROUP_SQL} AS "canShare"
             FROM moviemo.film_lists l WHERE l.id = $1 AND l.owner_id = $2 FOR SHARE`,
            [action.listId, userId],
          );
          if (!ownedList) {
            throw new ApiError(404, "LIST_NOT_FOUND", "내 리스트를 찾을 수 없어요.");
          }
          if (!ownedList.canShare) {
            throw new ApiError(400, "PRIVATE_LIST", "나만 보기 리스트는 그룹에 공유할 수 없어요.");
          }
          const inserted = await client.query(
            `INSERT INTO moviemo.group_shares(id,group_id,author_id,list_id,note)
          VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
            [randomUUID(), action.groupId, userId, action.listId, action.note],
          );
          if (!inserted.rows.length) {
            throw new ApiError(409, "ALREADY_SHARED", "이미 이 그룹에 공유한 리스트예요.");
          }
        }
        if (action.action === "removeShare") {
          const deleted = await client.query(
            "DELETE FROM moviemo.group_shares WHERE id=$1 AND group_id=$2 AND author_id=$3 RETURNING id",
            [action.shareId, action.groupId, userId],
          );
          if (!deleted.rows.length) {
            throw groupNotFound();
          }
        }
        return { ok: true };
      }),
  };
}
