import "server-only";
import type { DatabaseClient } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";

// 이전 버전에서 취소되지 않은 초대는 두 사람이 다시 친구가 되어도 되살리지 않는다.
export const INVITATION_FRIENDSHIP = `
  SELECT 1 FROM moviemo.friendships f
  WHERE f.status = 'accepted' AND f.created_at <= invitation.created_at
    AND NOT moviemo.members_blocked(invitation.user_id, invitation.invited_by)
    AND ((f.requester_id = invitation.invited_by AND f.recipient_id = invitation.user_id)
      OR (f.recipient_id = invitation.invited_by AND f.requester_id = invitation.user_id))`;

export async function inviteFriends(
  client: DatabaseClient,
  groupId: string,
  inviterId: string,
  inviteeIds: string[],
) {
  for (const inviteeId of inviteeIds) {
    // 초대를 저장하는 동안 친구 삭제가 먼저 완료되지 않게 한다.
    const { rows: [friendship] } = await client.query<{ createdAt: string }>(
      `SELECT created_at::text AS "createdAt" FROM moviemo.friendships
       WHERE status = 'accepted' AND NOT moviemo.members_blocked($1, $2) AND (
         (requester_id = $1 AND recipient_id = $2)
         OR (requester_id = $2 AND recipient_id = $1)
       ) FOR SHARE`,
      [inviterId, inviteeId],
    );
    if (!friendship) {
      throw new ApiError(400, "NOT_FRIEND", "친구에게만 초대장을 보낼 수 있어요.");
    }

    await client.query(
      `INSERT INTO moviemo.group_members AS invitation
         (group_id, user_id, status, invited_by, created_at)
       VALUES ($1, $2, 'invited', $3, statement_timestamp())
       ON CONFLICT (group_id, user_id) DO UPDATE
         SET invited_by = EXCLUDED.invited_by, created_at = EXCLUDED.created_at
         WHERE invitation.status = 'invited' AND invitation.created_at < $4::timestamptz`,
      [groupId, inviteeId, inviterId, friendship.createdAt],
    );
  }
}

export async function cancelGroupInvitationsBetween(
  client: DatabaseClient,
  userId: string,
  friendId: string,
) {
  await client.query(
    `DELETE FROM moviemo.group_members
     WHERE status = 'invited' AND (
       (invited_by = $1 AND user_id = $2)
       OR (invited_by = $2 AND user_id = $1)
     )`,
    [userId, friendId],
  );
}
