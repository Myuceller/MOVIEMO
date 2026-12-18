import "server-only";
import { getDatabasePool, type DatabaseClient, type DatabasePool } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import { readStoredArchive } from "./repository";

export type ArchiveTransfer = {
  anonymousUserId: string;
  accountUserId: string;
};

async function lockArchiveOwners(client: DatabaseClient, transfer: ArchiveTransfer) {
  // 첫 저장과 동시에 연동하더라도 두 소유자 행을 항상 같은 순서로 확보한다.
  const userIds = [transfer.anonymousUserId, transfer.accountUserId];
  await client.query(
    `INSERT INTO scenelog.archive_owners (user_id)
     SELECT user_id FROM (VALUES ($1), ($2)) AS owners(user_id)
     ORDER BY user_id ON CONFLICT DO NOTHING`,
    userIds,
  );
  const { rows } = await client.query<{ userId: string; mergedInto: string | null }>(
    `SELECT user_id AS "userId", merged_into_user_id AS "mergedInto"
     FROM scenelog.archive_owners WHERE user_id IN ($1, $2)
     ORDER BY user_id FOR UPDATE`,
    userIds,
  );
  const source = rows.find(owner => owner.userId === transfer.anonymousUserId);
  const destination = rows.find(owner => owner.userId === transfer.accountUserId);
  if (!source || !destination || destination.mergedInto || (source.mergedInto && source.mergedInto !== destination.userId)) {
    throw new ApiError(409, "ARCHIVE_ALREADY_MERGED", "이미 다른 계정으로 이전된 기록입니다.");
  }
  return { alreadyMerged: source.mergedInto === destination.userId };
}

async function appendAnonymousArchive(client: DatabaseClient, transfer: ArchiveTransfer) {
  const userIds = [transfer.anonymousUserId, transfer.accountUserId];
  // 기존 영화 정보와 찜 순서를 우선한다. 중간에 삭제한 자리가 있어도 끝에 이어 붙인다.
  await client.query(
    `INSERT INTO scenelog.archive_movies (user_id, movie_id, position, metadata)
     SELECT $2, movie_id,
       (SELECT COALESCE(MAX(position), -1) FROM scenelog.archive_movies WHERE user_id = $2)
         + row_number() OVER (ORDER BY position, movie_id),
       metadata
     FROM scenelog.archive_movies WHERE user_id = $1
     ON CONFLICT (user_id, movie_id) DO NOTHING`,
    userIds,
  );
  await client.query(
    `INSERT INTO scenelog.watchlist (user_id, movie_id, position)
     SELECT $2, movie_id,
       (SELECT COALESCE(MAX(position), -1) FROM scenelog.watchlist WHERE user_id = $2)
         + row_number() OVER (ORDER BY position, movie_id)
     FROM scenelog.watchlist WHERE user_id = $1
     ON CONFLICT (user_id, movie_id) DO NOTHING`,
    userIds,
  );
  // 같은 영화의 감상도 각각의 관람이다. 기록 ID가 겹칠 때만 새 ID를 발급한다.
  await client.query(
    `INSERT INTO scenelog.viewing_logs (
       user_id, id, movie_id, position, rating_tenths, watched_on, review, themes, tier, spoiler, created_at
     )
     SELECT $2,
       CASE WHEN existing.id IS NULL THEN guest.id ELSE gen_random_uuid()::text END,
       guest.movie_id,
       (SELECT COALESCE(MAX(position), -1) FROM scenelog.viewing_logs WHERE user_id = $2)
         + row_number() OVER (ORDER BY guest.position, guest.id),
       guest.rating_tenths, guest.watched_on, guest.review, guest.themes, guest.tier, guest.spoiler, guest.created_at
     FROM scenelog.viewing_logs guest
     LEFT JOIN scenelog.viewing_logs existing ON existing.user_id = $2 AND existing.id = guest.id
     WHERE guest.user_id = $1`,
    userIds,
  );
  await client.query(
    `UPDATE scenelog.archive_owners SET revision = revision + 1, updated_at = now()
     WHERE user_id = $1`,
    [transfer.accountUserId],
  );
}

export function createArchiveMerger(getDb: () => DatabasePool = getDatabasePool) {
  return async function mergeAnonymousArchive(transfer: ArchiveTransfer) {
    const { anonymousUserId, accountUserId } = transfer;
    if (anonymousUserId === accountUserId) {
      throw new ApiError(400, "INVALID_MERGE_ACCOUNTS", "같은 계정으로 기록을 이전할 수 없습니다.");
    }
    try {
      await inTransaction(getDb(), async client => {
        const { alreadyMerged } = await lockArchiveOwners(client, transfer);
        if (alreadyMerged) return;

        // 두 보관함의 저장 형식을 먼저 검증한다. 형식이 깨진 원본은 삭제하지 않는다.
        const source = await readStoredArchive(client, anonymousUserId);
        if (source.archive.catalog.length) {
          await readStoredArchive(client, accountUserId);
          await appendAnonymousArchive(client, transfer);
          // 원본 영화에 연결된 관람 기록과 찜도 같은 트랜잭션에서 함께 정리된다.
          await client.query("DELETE FROM scenelog.archive_movies WHERE user_id = $1", [anonymousUserId]);
        }
        await client.query(
          `UPDATE scenelog.archive_owners
           SET merged_into_user_id = $2, revision = revision + 1, updated_at = now()
           WHERE user_id = $1`,
          [anonymousUserId, accountUserId],
        );
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "ARCHIVE_MERGE_UNAVAILABLE", "기록을 이전하지 못했습니다. 다시 시도해 주세요.");
    }
  };
}
