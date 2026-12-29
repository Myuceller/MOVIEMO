import "server-only";
import type { User } from "@supabase/supabase-js";
import { initialProfileName } from "@/lib/profile-name";
import { mergeGuestArchive } from "@/server/archive/merge-guest";
import { getDatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import { mergeGuestSocial } from "@/server/social/merge-guest";
import { createGuestProfile } from "./guest-profile";

function accountChanged() {
  return new ApiError(409, "ACCOUNT_CHANGED", "계정 상태가 변경됐어요. 다시 확인해 주세요.");
}

async function lockActiveAccounts(client: DatabaseClient, sourceId: string, targetId: string) {
  // 같은 계정의 탈퇴 예약과 병합은 동시에 진행하지 않는다.
  const ids = [sourceId, targetId].sort();
  for (const userId of ids) {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [userId]);
  }
  // 토큰을 확인한 후 원래 계정이 가입으로 전환되었거나 탈퇴 중이면 중단한다.
  const { rows } = await client.query(
    `SELECT id FROM auth.users u
     WHERE ((id = $1::uuid AND is_anonymous IS TRUE) OR (id = $2::uuid AND is_anonymous IS FALSE))
       AND deleted_at IS NULL AND NOT EXISTS (
         SELECT 1 FROM moviemo.pending_account_cleanups cleanup WHERE cleanup.user_id = u.id
       )
     ORDER BY id FOR SHARE`,
    [sourceId, targetId],
  );
  if (rows.length !== 2) throw accountChanged();
}

async function lockArchives(client: DatabaseClient, sourceId: string, targetId: string) {
  const accounts = [sourceId, targetId];
  await client.query(
    "INSERT INTO moviemo.archive_owners (user_id) VALUES ($1), ($2) ON CONFLICT DO NOTHING",
    accounts,
  );
  const { rows } = await client.query<{ user_id: string; merged_into_user_id: string | null }>(
    `SELECT user_id, merged_into_user_id FROM moviemo.archive_owners
     WHERE user_id IN ($1, $2) ORDER BY user_id FOR UPDATE`,
    accounts,
  );
  const source = rows.find(row => row.user_id === sourceId);
  const target = rows.find(row => row.user_id === targetId);
  if (!source || !target || target.merged_into_user_id) throw accountChanged();
  if (source.merged_into_user_id && source.merged_into_user_id !== targetId) {
    throw new ApiError(409, "ARCHIVE_ALREADY_MERGED", "이미 다른 계정에 합친 기록이에요.");
  }
  return { alreadyMerged: source.merged_into_user_id === targetId };
}

export async function mergeIntoMember(source: User, target: User) {
  if (source.is_anonymous !== true || target.is_anonymous !== false || source.id === target.id) {
    throw accountChanged();
  }
  await inTransaction(getDatabasePool(), async client => {
    await client.query("SET LOCAL row_security = off");
    await lockActiveAccounts(client, source.id, target.id);
    const { alreadyMerged } = await lockArchives(client, source.id, target.id);
    // 응답이 유실된 경우 동일 계정으로의 재시도는 성공으로 돌려준다.
    if (alreadyMerged) return;

    await createGuestProfile(client, source.id);
    await client.query(
      "INSERT INTO moviemo.profiles (user_id, display_name) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [target.id, initialProfileName(target.id, target.user_metadata?.display_name)],
    );
    const accounts = [source.id, target.id];
    const profiles = await client.query(
      "SELECT user_id FROM moviemo.profiles WHERE user_id IN ($1, $2) ORDER BY user_id FOR UPDATE",
      accounts,
    );
    if (profiles.rows.length !== 2) throw accountChanged();

    await mergeGuestArchive(client, source.id, target.id);
    await mergeGuestSocial(client, source.id, target.id);
    await client.query("UPDATE moviemo.archive_owners SET merged_into_user_id = $2 WHERE user_id = $1", accounts);
    await client.query("DELETE FROM moviemo.profiles WHERE user_id = $1", [source.id]);
  });
}
