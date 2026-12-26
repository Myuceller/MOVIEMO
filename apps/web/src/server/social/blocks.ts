import "server-only";
import type { User } from "@supabase/supabase-js";
import { initialProfileName } from "@/lib/profile-name";
import { getDatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { cancelGroupInvitationsBetween } from "@/server/groups/invitations";
import { ApiError } from "@/server/http/errors";

interface BlockedMember {
  userId: string;
  displayName: string;
}

export async function listBlockedMembers(userId: string): Promise<BlockedMember[]> {
  const client = await getDatabasePool().connect();
  try {
    const { rows } = await client.query<BlockedMember>(
      `SELECT p.user_id AS "userId", p.display_name AS "displayName"
       FROM moviemo.member_blocks b JOIN moviemo.profiles p ON p.user_id = b.blocked_id
       WHERE b.blocker_id = $1 ORDER BY b.created_at DESC, b.blocked_id`,
      [userId],
    );
    return rows;
  } finally {
    client.release();
  }
}

// 친구 요청과 차단은 같은 순서로 두 프로필을 잠근다. 그룹 초대의 외래 키 검사는 허용한다.
export async function lockMemberPair(client: DatabaseClient, userId: string, targetId: string) {
  const { rows } = await client.query(
    "SELECT user_id FROM moviemo.profiles WHERE user_id IN ($1, $2) ORDER BY user_id FOR NO KEY UPDATE",
    [userId, targetId],
  );
  if (rows.length !== 2) throw new ApiError(404, "PROFILE_NOT_FOUND", "사용자를 찾을 수 없습니다.");
}

export async function blockMember(actor: Pick<User, "id" | "user_metadata">, targetId: string) {
  await inTransaction(getDatabasePool(), async (client) => {
    await client.query(
      "INSERT INTO moviemo.profiles (user_id, display_name) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING",
      [actor.id, initialProfileName(actor.id, actor.user_metadata?.display_name)],
    );
    await lockMemberPair(client, actor.id, targetId);
    await client.query(
      "INSERT INTO moviemo.member_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [actor.id, targetId],
    );
    // 초대가 친구 관계를 읽기 잠금한 상태일 수 있어, 이 삭제가 끝난 뒤에 초대를 다시 찾는다.
    await client.query(
      `DELETE FROM moviemo.friendships
       WHERE (requester_id = $1 AND recipient_id = $2) OR (requester_id = $2 AND recipient_id = $1)`,
      [actor.id, targetId],
    );
    await cancelGroupInvitationsBetween(client, actor.id, targetId);
  });
}

export async function unblockMember(userId: string, targetId: string) {
  await inTransaction(getDatabasePool(), async (client) => {
    await lockMemberPair(client, userId, targetId);
    await client.query(
      "DELETE FROM moviemo.member_blocks WHERE blocker_id = $1 AND blocked_id = $2",
      [userId, targetId],
    );
  });
}
