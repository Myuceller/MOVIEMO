import "server-only";
import type { DatabaseClient } from "@/server/db/pool";

// 보관함 두 개를 잠근 상태에서 호출한다. 영화와 찜은 한 번, 재관람은 각각 남긴다.
export async function mergeGuestArchive(client: DatabaseClient, sourceId: string, targetId: string) {
  const accounts = [sourceId, targetId];
  // 공유 중인 기본표에 병합 전의 게스트 평가가 자동으로 추가되지 않게 한다.
  // 사용자가 직접 표를 편집해 넣을 수 있고, 비공개 기본표의 자동 동기화는 그대로 둔다.
  await client.query(
    `WITH incoming AS (
       SELECT DISTINCT movie_id FROM moviemo.viewing_logs
       WHERE user_id = $1 AND (rating_tenths IS NOT NULL OR tier IS NOT NULL)
     )
     UPDATE moviemo.tier_lists board
     SET seen_movie_ids = board.seen_movie_ids || (
       SELECT jsonb_agg(movie_id) FROM incoming
       WHERE NOT (board.seen_movie_ids ? movie_id)
     )
     WHERE owner_id = $2 AND is_default AND visibility <> 'private'
       AND EXISTS (SELECT 1 FROM incoming WHERE NOT (board.seen_movie_ids ? movie_id))`,
    accounts,
  );

  await client.query(
    `INSERT INTO moviemo.archive_movies (user_id, movie_id, position, metadata)
     SELECT $2, movie_id,
            position + (SELECT COALESCE(max(position) + 1, 0) FROM moviemo.archive_movies WHERE user_id = $2),
            metadata
     FROM moviemo.archive_movies WHERE user_id = $1
     ON CONFLICT (user_id, movie_id) DO NOTHING`,
    accounts,
  );

  // 이전 백업 등으로 ID까지 같은 기록이 있다. 내용이 다른 경우에만 새 ID를 발급하고
  // 해당 리뷰를 가리키던 신고도 함께 이동한다. 기존 계정의 기록은 수정하지 않는다.
  await client.query(
    `WITH collisions AS MATERIALIZED (
       SELECT guest.id, gen_random_uuid()::text AS new_id
       FROM moviemo.viewing_logs guest JOIN moviemo.viewing_logs member ON guest.id = member.id
       WHERE guest.user_id = $1 AND member.user_id = $2
         AND (to_jsonb(guest) - 'user_id' - 'position') <> (to_jsonb(member) - 'user_id' - 'position')
     ), reports AS (
       UPDATE moviemo.member_reports report SET target_id = collision.new_id
       FROM collisions collision
       WHERE report.target_user_id = $1 AND report.target_type = 'review' AND report.target_id = collision.id
     )
     UPDATE moviemo.viewing_logs guest SET id = collision.new_id
     FROM collisions collision WHERE guest.user_id = $1 AND guest.id = collision.id`,
    accounts,
  );
  await client.query(
    `INSERT INTO moviemo.viewing_logs
       (user_id, id, movie_id, position, rating_tenths, watched_on, review, themes, tier, spoiler, created_at)
     SELECT $2, id, movie_id,
            position + (SELECT COALESCE(max(position) + 1, 0) FROM moviemo.viewing_logs WHERE user_id = $2),
            rating_tenths, watched_on, review, themes, tier, spoiler, created_at
     FROM moviemo.viewing_logs WHERE user_id = $1
     ON CONFLICT (user_id, id) DO NOTHING`,
    accounts,
  );
  await client.query(
    `INSERT INTO moviemo.watchlist (user_id, movie_id, position)
     SELECT $2, movie_id,
            position + (SELECT COALESCE(max(position) + 1, 0) FROM moviemo.watchlist WHERE user_id = $2)
     FROM moviemo.watchlist WHERE user_id = $1
     ON CONFLICT (user_id, movie_id) DO NOTHING`,
    accounts,
  );
  await client.query(
    `UPDATE moviemo.archive_owners SET revision = revision + 1, updated_at = now()
     WHERE user_id = $2 AND EXISTS (SELECT 1 FROM moviemo.archive_movies WHERE user_id = $1)`,
    accounts,
  );
  await client.query("DELETE FROM moviemo.archive_movies WHERE user_id = $1", [sourceId]);
}
