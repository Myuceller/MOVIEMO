import "server-only";
import { getDatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import { avatarUrl } from "@/server/supabase/storage";

// 변환과 저장소 업로드 전에 제한한다. 여러 서버가 같은 프로필의 카운터를 공유한다.
export async function reserveGuestUpload(userId: string) {
  await inTransaction(getDatabasePool(), async client => {
    const result = await client.query(
      `UPDATE moviemo.profiles
       SET avatar_attempts = CASE WHEN avatar_window_start > now() - interval '1 minute'
           THEN avatar_attempts + 1 ELSE 1 END,
           avatar_window_start = CASE WHEN avatar_window_start > now() - interval '1 minute'
           THEN avatar_window_start ELSE now() END
       WHERE user_id = $1 AND (avatar_window_start IS NULL
         OR avatar_window_start <= now() - interval '1 minute' OR avatar_attempts < 6)
       RETURNING user_id`,
      [userId],
    );
    if (!result.rows.length) {
      throw new ApiError(429, "AVATAR_RATE_LIMIT", "사진 변경이 너무 잦아요. 잠시 후 다시 시도해 주세요.");
    }
  });
}

export async function canRemoveAvatar(ownerId: string, path: string) {
  if (path.startsWith(ownerId + "/")) return true;
  const source = path.split("/")[0];
  return inTransaction(getDatabasePool(), async client => {
    const result = await client.query(
      "SELECT 1 FROM moviemo.merged_avatar_folders WHERE owner_id = $1 AND source_id = $2 AND saved_path IS NULL",
      [ownerId, source],
    );
    return result.rows.length === 1;
  });
}

export async function readSavedAvatars(client: DatabaseClient, ownerId: string) {
  const { rows } = await client.query<{ source_id: string; saved_path: string }>(
    `SELECT source_id, saved_path FROM moviemo.merged_avatar_folders
     WHERE owner_id = $1 AND saved_path IS NOT NULL ORDER BY source_id`,
    [ownerId],
  );
  return rows.map(row => ({ sourceId: row.source_id, url: avatarUrl(row.saved_path) }));
}

export async function takeSavedAvatar(client: DatabaseClient, ownerId: string, sourceId: string) {
  const { rows: [saved] } = await client.query<{ saved_path: string }>(
    `SELECT saved_path FROM moviemo.merged_avatar_folders
     WHERE owner_id = $1 AND source_id = $2 AND saved_path IS NOT NULL FOR UPDATE`,
    [ownerId, sourceId],
  );
  if (!saved) throw new ApiError(404, "AVATAR_NOT_FOUND", "보관한 사진을 찾지 못했어요.");
  await client.query(
    "UPDATE moviemo.merged_avatar_folders SET saved_path = NULL WHERE owner_id = $1 AND source_id = $2",
    [ownerId, sourceId],
  );
  return saved.saved_path;
}
