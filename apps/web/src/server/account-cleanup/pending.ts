import "server-only";
import type { DatabasePool } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";

export function requireRecentSession(pool: DatabasePool, userId: string, sessionId: string) {
  return inTransaction(pool, async client => {
    // 갱신된 토큰의 발급일이나 다른 기기의 최근 로그인 시각으로 대신할 수 없다.
    const session = await client.query(`
      SELECT 1 FROM auth.sessions s
      JOIN auth.users u ON u.id = s.user_id
      WHERE s.id = $1::uuid AND s.user_id = $2::uuid AND u.deleted_at IS NULL
        AND s.created_at BETWEEN now() - interval '15 minutes' AND now()`,
      [sessionId, userId],
    );
    if (!session.rows.length) {
      throw new ApiError(403, "REAUTHENTICATION_REQUIRED", "탈퇴하려면 다시 로그인해 주세요.");
    }
  });
}

export function beginAccountCleanup(pool: DatabasePool, userId: string, guestSessionId?: string) {
  return inTransaction(pool, async client => {
    // Auth 삭제 후에야 앱 정리 권한 부족을 발견하면 회원이 공개 기록을 직접 회수할 수 없다.
    const unavailable = await client.query(`
      SELECT 1 FROM (VALUES
        ('moviemo.profiles', 'SELECT UPDATE DELETE'),
        ('moviemo.archive_owners', 'SELECT DELETE'),
        ('moviemo.viewing_logs', 'SELECT'),
        ('moviemo.merged_avatar_folders', 'SELECT DELETE'),
        ('moviemo.film_lists', 'SELECT'),
        ('moviemo.tier_lists', 'SELECT'),
        ('moviemo.friend_groups', 'SELECT UPDATE'),
        ('moviemo.group_members', 'SELECT UPDATE'),
        ('moviemo.pending_account_cleanups', 'SELECT INSERT UPDATE DELETE')
      ) AS required(table_name, permissions)
      CROSS JOIN LATERAL unnest(string_to_array(permissions, ' ')) AS permission(action)
      WHERE row_security_active(table_name::regclass)
         OR NOT has_table_privilege(table_name, permission.action)
      LIMIT 1`);
    if (unavailable.rows.length) {
      throw new ApiError(503, "CLEANUP_UNAVAILABLE", "계정 정리를 시작할 수 없어요. 계정 문의를 이용해 주세요.");
    }
    // 외부 API를 호출하기 전에 복구 단서를 커밋한다. 끊긴 요청은 5분 뒤 다시 시도할 수 있다.
    // 병합이 먼저 시작되었다면 두 계정의 데이터 이전이 끝날 때까지 기다린다.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [userId]);
    // 익명 계정에는 다시 로그인할 수단이 없다. 원래 기기의 세션과 현재 익명 상태를 함께 확인한다.
    if (guestSessionId) {
      const active = await client.query(
        `SELECT 1 FROM auth.sessions s JOIN auth.users u ON u.id = s.user_id
         WHERE s.id = $1::uuid AND u.id = $2::uuid AND u.is_anonymous IS TRUE AND u.deleted_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM moviemo.archive_owners WHERE user_id = $2::text AND merged_into_user_id IS NOT NULL
           )
         FOR SHARE OF u`,
        [guestSessionId, userId],
      );
      if (!active.rows.length) throw new ApiError(409, "ACCOUNT_CHANGED", "게스트 계정 상태가 변경됐어요.");
    }
    const reservation = await client.query(`
      INSERT INTO moviemo.pending_account_cleanups (user_id) VALUES ($1)
      ON CONFLICT (user_id) DO UPDATE SET requested_at = now()
      WHERE pending_account_cleanups.requested_at < now() - interval '5 minutes'
      RETURNING user_id`, [userId]);
    if (!reservation.rows.length) {
      throw new ApiError(409, "DELETION_IN_PROGRESS", "탈퇴 처리 중이에요. 잠시 후 확인해 주세요.");
    }
  });
}

export function finishAccountCleanup(pool: DatabasePool, userId: string) {
  return inTransaction(pool, async client => {
    await client.query("DELETE FROM moviemo.pending_account_cleanups WHERE user_id = $1", [userId]);
  });
}

export function listPendingCleanups(pool: DatabasePool) {
  return inTransaction(pool, async client => {
    const pending = await client.query(`
      SELECT p.user_id, p.requested_at, (u.id IS NOT NULL) AS has_active_auth
      FROM moviemo.pending_account_cleanups p
      LEFT JOIN auth.users u ON u.id = p.user_id AND u.deleted_at IS NULL
      ORDER BY p.requested_at`);
    return pending.rows;
  });
}
