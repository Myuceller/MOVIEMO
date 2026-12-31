import "server-only";
import type { User } from "@supabase/supabase-js";
import { getDatabasePool } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";

function accountChanged() {
  return new ApiError(409, "ACCOUNT_CHANGED", "계정 상태가 변경됐어요. 다시 확인해 주세요.");
}

// 구버전에서 서버 응답을 받기 전에 앱이 종료된 경우에만 완료된 이전을 확인한다.
export async function requireCompletedGuestMerge(guest: User, member: User) {
  if (guest.is_anonymous !== true || member.is_anonymous !== false || guest.id === member.id) {
    throw accountChanged();
  }

  const accounts = await inTransaction(getDatabasePool(), async client => {
    await client.query("SET TRANSACTION READ ONLY");
    await client.query("SET LOCAL row_security = off");
    // 배포 직전 구버전 서버가 이미 시작한 이전이 있으면 그 결과까지 기다린다.
    await client.query("SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))", [guest.id]);
    const { rows } = await client.query<{ id: string; merged_into_user_id: string | null }>(
      `SELECT u.id, archive.merged_into_user_id
       FROM auth.users u
       LEFT JOIN moviemo.archive_owners archive ON archive.user_id = u.id::text
       WHERE ((u.id = $1::uuid AND u.is_anonymous IS TRUE)
           OR (u.id = $2::uuid AND u.is_anonymous IS FALSE))
         AND u.deleted_at IS NULL AND NOT EXISTS (
           SELECT 1 FROM moviemo.pending_account_cleanups cleanup WHERE cleanup.user_id = u.id
         )`,
      [guest.id, member.id],
    );
    return rows;
  });

  const source = accounts.find(account => account.id === guest.id);
  const target = accounts.find(account => account.id === member.id);
  if (!source || !target || target.merged_into_user_id) {
    throw accountChanged();
  }
  if (!source.merged_into_user_id) {
    throw new ApiError(410, "ACCOUNT_MERGE_DISABLED", "게스트와 기존 계정은 각각 따로 사용해 주세요.");
  }
  if (source.merged_into_user_id !== member.id) {
    throw new ApiError(409, "ARCHIVE_ALREADY_MERGED", "이미 다른 계정에 합친 기록이에요.");
  }
}
