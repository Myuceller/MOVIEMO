import "server-only";
import { initialProfileName } from "@/lib/profile-name";
import { getDatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";

// 반드시 검증한 익명 ID와 트랜잭션 전용 연결을 사용한다. 풀에 설정을 남기지 않는다.
export async function createGuestProfile(client: DatabaseClient, userId: string) {
  await client.query("SELECT set_config('moviemo.verified_guest_id', $1, true)", [userId]);
  await client.query(
    `INSERT INTO moviemo.profiles (user_id, display_name, collection_visibility)
     VALUES ($1, $2, 'private') ON CONFLICT (user_id) DO NOTHING`,
    [userId, initialProfileName(userId, undefined)],
  );
}

async function requireUnmergedGuest(client: DatabaseClient, userId: string) {
  const { rows: [account] } = await client.query<{ merged: boolean; registered: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM moviemo.archive_owners WHERE user_id = $1 AND merged_into_user_id IS NOT NULL
     ) AS merged, EXISTS (SELECT 1 FROM moviemo.profiles WHERE user_id = $1) AS registered`,
    [userId],
  );
  if (account.merged) {
    throw new ApiError(409, "ARCHIVE_ALREADY_MERGED", "이미 계정에 합친 기록이에요. 연결한 계정으로 로그인해 주세요.");
  }
  return account;
}

export async function requireActiveGuest(userId: string) {
  const pool = getDatabasePool();
  const client = await pool.connect();
  try {
    const account = await requireUnmergedGuest(client, userId);
    if (account.registered) return;
  } finally {
    client.release();
  }

  await inTransaction(pool, async connection => {
    // 계정 잠금(0)은 첫 기록 저장과 공유하고, 프로필 생성(1)만 같은 게스트끼리 직렬화한다.
    await connection.query("SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))", [userId]);
    await connection.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1))", [userId]);

    // 대기 중 다른 요청이 계정을 병합했거나 기본 닉네임을 먼저 등록했을 수 있다.
    const account = await requireUnmergedGuest(connection, userId);
    if (!account.registered) await createGuestProfile(connection, userId);
  });
}
