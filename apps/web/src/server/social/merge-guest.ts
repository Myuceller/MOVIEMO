import "server-only";
import type { DatabaseClient } from "@/server/db/pool";

type MergeAccounts = [sourceId: string, targetId: string];

// 호출자가 두 프로필을 잠근 트랜잭션에서 실행하고, 마지막에 원본 프로필을 삭제한다.
// 새 소유자에게 복사한 행과 중복·자기 자신과의 관계는 원본 삭제 시 FK로 정리된다.
export async function mergeGuestSocial(client: DatabaseClient, sourceId: string, targetId: string) {
  if (sourceId === targetId) {
    throw new Error("같은 프로필끼리 병합할 수 없습니다.");
  }
  const accounts: MergeAccounts = [sourceId, targetId];

  // 투표 저장과 같은 그룹 잠금으로 단일 선택 투표에 표가 두 장 들어가지 않게 한다.
  await client.query(
    `SELECT id FROM moviemo.friend_groups
     WHERE id IN (SELECT group_id FROM moviemo.group_members WHERE user_id = $1)
     ORDER BY id FOR UPDATE`,
    [sourceId],
  );
  await mergeMemberSafety(client, accounts);
  await mergeFriendships(client, accounts);
  await mergeGroups(client, accounts);
  await mergeProfileCollections(client, accounts);
}

async function mergeMemberSafety(client: DatabaseClient, accounts: MergeAccounts) {
  await client.query(
    `WITH restrictions AS (
       UPDATE moviemo.contribution_restrictions SET user_id = $2 WHERE user_id = $1
     )
     INSERT INTO moviemo.member_blocks (blocker_id, blocked_id, created_at)
     SELECT CASE WHEN blocker_id = $1 THEN $2 ELSE blocker_id END,
            CASE WHEN blocked_id = $1 THEN $2 ELSE blocked_id END, created_at
     FROM moviemo.member_blocks
     WHERE $1 IN (blocker_id, blocked_id) AND $2 NOT IN (blocker_id, blocked_id)
     ON CONFLICT DO NOTHING`,
    accounts,
  );

  // 동일 대상의 미결 신고가 겹치면 기존 계정의 접수 번호를 유지한다.
  await client.query(
    `WITH transferred AS (
       SELECT id, target_type, target_id, status,
              CASE WHEN reporter_id = $1 THEN $2 ELSE reporter_id END AS reporter_id,
              CASE WHEN target_user_id = $1 THEN $2 ELSE target_user_id END AS target_user_id
       FROM moviemo.member_reports
       WHERE $1 IN (reporter_id, target_user_id) AND $2 NOT IN (reporter_id, target_user_id)
     )
     UPDATE moviemo.member_reports report
     SET reporter_id = moved.reporter_id, target_user_id = moved.target_user_id
     FROM transferred moved
     WHERE report.id = moved.id AND NOT EXISTS (
       SELECT 1 FROM moviemo.member_reports existing
       WHERE existing.status = 'pending' AND moved.status = 'pending'
         AND existing.reporter_id = moved.reporter_id AND existing.target_user_id = moved.target_user_id
         AND existing.target_type = moved.target_type AND existing.target_id = moved.target_id
     )`,
    accounts,
  );
}

async function mergeFriendships(client: DatabaseClient, accounts: MergeAccounts) {
  // 차단은 어느 계정에서 시작했든 유지한다. 기간이 있는 운영 제재는 친구를 끊지 않는다.
  await client.query(
    `WITH blocked_peers AS (
       SELECT blocked_id AS peer_id FROM moviemo.member_blocks WHERE blocker_id = $2
       UNION
       SELECT blocker_id FROM moviemo.member_blocks WHERE blocked_id = $2
     )
     DELETE FROM moviemo.friendships
     WHERE (requester_id IN ($1, $2) AND recipient_id IN (SELECT peer_id FROM blocked_peers))
        OR (recipient_id IN ($1, $2) AND requester_id IN (SELECT peer_id FROM blocked_peers))`,
    accounts,
  );

  // 친구 관계의 생성일을 합치기 전에 이미 만료된 초대를 제거해 복원을 막는다.
  await client.query(
    `DELETE FROM moviemo.group_members invitation
     WHERE status = 'invited' AND (user_id IN ($1, $2) OR invited_by IN ($1, $2))
       AND ((user_id IN ($1, $2) AND invited_by IN ($1, $2)) OR NOT EXISTS (
         SELECT 1 FROM moviemo.friendships f
         WHERE f.status = 'accepted' AND f.created_at <= invitation.created_at
           AND ((f.requester_id = invitation.invited_by AND f.recipient_id = invitation.user_id)
             OR (f.recipient_id = invitation.invited_by AND f.requester_id = invitation.user_id))
       ))`,
    accounts,
  );

  // 반대 방향의 대기 요청 둘은 자동 수락하지 않는다. 이미 수락된 관계만 우선한다.
  await client.query(
    `WITH legacy_follows AS (
       INSERT INTO moviemo.follows (follower_id, following_id, created_at)
       SELECT CASE WHEN follower_id = $1 THEN $2 ELSE follower_id END,
              CASE WHEN following_id = $1 THEN $2 ELSE following_id END, created_at
       FROM moviemo.follows
       WHERE $1 IN (follower_id, following_id) AND $2 NOT IN (follower_id, following_id)
       ON CONFLICT DO NOTHING
     )
     INSERT INTO moviemo.friendships AS existing
       (requester_id, recipient_id, status, created_at, updated_at)
     SELECT CASE WHEN requester_id = $1 THEN $2 ELSE requester_id END,
            CASE WHEN recipient_id = $1 THEN $2 ELSE recipient_id END,
            status, created_at, updated_at
     FROM moviemo.friendships
     WHERE $1 IN (requester_id, recipient_id) AND $2 NOT IN (requester_id, recipient_id)
     ON CONFLICT (LEAST(requester_id, recipient_id), GREATEST(requester_id, recipient_id))
     DO UPDATE SET status = 'accepted',
       created_at = CASE WHEN existing.status = 'pending' THEN EXCLUDED.created_at
                         ELSE LEAST(existing.created_at, EXCLUDED.created_at) END,
       updated_at = GREATEST(existing.updated_at, EXCLUDED.updated_at)
     WHERE EXCLUDED.status = 'accepted'`,
    accounts,
  );
}

async function mergeGroups(client: DatabaseClient, accounts: MergeAccounts) {
  // 다른 그룹원의 초대자도 변경해야 원본 프로필의 연쇄 삭제에서 멤버 자격이 유지된다.
  await client.query(
    `WITH owned_groups AS (
       UPDATE moviemo.friend_groups SET owner_id = $2 WHERE owner_id = $1
     )
     UPDATE moviemo.group_members SET invited_by = $2 WHERE invited_by = $1`,
    accounts,
  );

  // 초대와 가입이 겹치면 가입이 우선이다. 양쪽이 모두 가입했다면 기존 계정의 설정을 따른다.
  await client.query(
    `INSERT INTO moviemo.group_members AS existing
       (group_id, user_id, status, invited_by, created_at, personal_photo)
     SELECT group_id, $2, status, invited_by, created_at, personal_photo
     FROM moviemo.group_members WHERE user_id = $1 FOR UPDATE
     ON CONFLICT (group_id, user_id) DO UPDATE SET
       status = 'member',
       invited_by = CASE WHEN existing.status = 'invited' THEN EXCLUDED.invited_by
                         ELSE existing.invited_by END,
       created_at = CASE WHEN existing.status = 'invited' THEN EXCLUDED.created_at
                         ELSE existing.created_at END,
       personal_photo = COALESCE(existing.personal_photo, EXCLUDED.personal_photo)
     WHERE EXCLUDED.status = 'member'`,
    accounts,
  );

  await client.query(
    `WITH shares AS (
       UPDATE moviemo.group_shares SET author_id = $2 WHERE author_id = $1
     ), polls AS (
       UPDATE moviemo.group_polls SET creator_id = $2 WHERE creator_id = $1
     ), candidates AS (
       UPDATE moviemo.group_poll_candidates SET added_by = $2 WHERE added_by = $1
     )
     INSERT INTO moviemo.group_share_watchers (share_id, user_id)
     SELECT share_id, $2 FROM moviemo.group_share_watchers WHERE user_id = $1
     ON CONFLICT DO NOTHING`,
    accounts,
  );

  // 익명 표까지 원본 테이블에서 옮긴다. 단일 선택은 기존 계정의 표를 우선한다.
  await client.query(
    `WITH legacy_votes AS (
       INSERT INTO moviemo.group_movie_votes (group_id, user_id, share_id, created_at)
       SELECT group_id, $2, share_id, created_at FROM moviemo.group_movie_votes WHERE user_id = $1
       ON CONFLICT DO NOTHING
     )
     INSERT INTO moviemo.group_poll_ballots (group_id, poll_id, candidate_id, user_id, created_at)
     SELECT vote.group_id, vote.poll_id, vote.candidate_id, $2, vote.created_at
     FROM moviemo.group_poll_ballots vote JOIN moviemo.group_polls poll ON poll.id = vote.poll_id
     WHERE vote.user_id = $1 AND (poll.allows_multiple OR NOT EXISTS (
       SELECT 1 FROM moviemo.group_poll_ballots existing
       WHERE existing.poll_id = vote.poll_id AND existing.user_id = $2
     ))
     ON CONFLICT DO NOTHING`,
    accounts,
  );
}

async function mergeProfileCollections(client: DatabaseClient, accounts: MergeAccounts) {
  // 저장소 파일은 옮기지 않는다. 원본 폴더의 정리 책임과 겹친 사진을 같은 트랜잭션에서 인계한다.
  await client.query(
    `INSERT INTO moviemo.merged_avatar_folders (source_id, owner_id, saved_path)
     SELECT guest.user_id, member.user_id,
            CASE WHEN member.avatar_path IS NOT NULL THEN guest.avatar_path END
     FROM moviemo.profiles guest CROSS JOIN moviemo.profiles member
     WHERE guest.user_id = $1 AND member.user_id = $2
       AND (guest.avatar_path IS NOT NULL OR guest.avatar_window_start IS NOT NULL)`,
    accounts,
  );

  // 기존 계정의 공개 범위를 유지하되, 어느 한쪽에서 숨긴 항목은 병합으로 공개되지 않게 한다.
  await client.query(
    `UPDATE moviemo.profiles member
     SET avatar_path = COALESCE(member.avatar_path, guest.avatar_path),
         equipped_title = CASE WHEN member.equipped_title = 'first-seat'
           THEN guest.equipped_title ELSE member.equipped_title END,
         share_ratings = member.share_ratings AND guest.share_ratings,
         share_reviews = member.share_reviews AND guest.share_reviews,
         updated_at = now()
     FROM moviemo.profiles guest WHERE guest.user_id = $1 AND member.user_id = $2`,
    accounts,
  );

  // 공개 기본 티어표가 기존 계정의 평가까지 자동 공개하지 않도록 일반 목록으로 보관한다.
  await client.query(
    `WITH lists AS (
       UPDATE moviemo.film_lists incoming SET owner_id = $2,
         creation_key = CASE WHEN NOT EXISTS (
           SELECT 1 FROM moviemo.film_lists owned
           WHERE owned.owner_id = $2 AND owned.creation_key = incoming.creation_key
         ) THEN incoming.creation_key END
       WHERE owner_id = $1
     ), tiers AS (
       UPDATE moviemo.tier_lists incoming SET owner_id = $2,
         creation_key = CASE WHEN NOT EXISTS (
           SELECT 1 FROM moviemo.tier_lists owned
           WHERE owned.owner_id = $2 AND owned.creation_key = incoming.creation_key
         ) THEN incoming.creation_key END,
         is_default = is_default AND visibility = 'private' AND NOT EXISTS (
           SELECT 1 FROM moviemo.tier_lists WHERE owner_id = $2 AND is_default
         )
       WHERE owner_id = $1
     ), bookmarks AS (
       INSERT INTO moviemo.list_bookmarks (user_id, curated_id, member_list_id, saved_at)
       SELECT $2, curated_id, member_list_id, saved_at FROM moviemo.list_bookmarks WHERE user_id = $1
       ON CONFLICT DO NOTHING
     )
     INSERT INTO moviemo.user_achievements AS owned (user_id, title_id, unlocked_at)
     SELECT $2, title_id, unlocked_at FROM moviemo.user_achievements WHERE user_id = $1
     ON CONFLICT (user_id, title_id) DO UPDATE
       SET unlocked_at = LEAST(owned.unlocked_at, EXCLUDED.unlocked_at)`,
    accounts,
  );
}
