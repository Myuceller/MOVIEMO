import "server-only";
import type { DatabasePool } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { z } from "zod";
import { AVATAR_BUCKET, getStorageAdmin } from "@/server/supabase/storage";

const AVATAR_BATCH_SIZE = 100;

async function readAccountAvatarPaths(userId: string) {
  const accountFolder = z.uuid().parse(userId).toLowerCase();
  const storage = getStorageAdmin();
  const { data: bucketInfo, error: bucketError } = await storage.getBucket(AVATAR_BUCKET);
  if (bucketError || bucketInfo?.id !== AVATAR_BUCKET) {
    throw new Error("프로필 사진 버킷과 관리자 접근 권한을 확인해 주세요.");
  }

  const bucket = storage.from(AVATAR_BUCKET);
  const paths: string[] = [];
  for (let offset = 0; ; offset += AVATAR_BATCH_SIZE) {
    const { data: files, error } = await bucket.list(accountFolder, {
      limit: AVATAR_BATCH_SIZE,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) {
      throw new Error("계정의 프로필 사진 목록을 조회하지 못했습니다.");
    }
    for (const file of files) {
      // The upload route stores individual WebP objects directly under the account UUID.
      if (!file.id || !/^[a-f0-9-]+\.webp$/.test(file.name)) {
        throw new Error("계정 사진 폴더에 예상하지 않은 경로가 있습니다. 저장소를 확인해 주세요.");
      }
      paths.push(`${accountFolder}/${file.name}`);
    }
    if (files.length < AVATAR_BATCH_SIZE) {
      return { accountFolder, bucket, paths };
    }
  }
}

async function ownedFolders(userId: string, pool: DatabasePool) {
  return inTransaction(pool, async client => {
    const { rows } = await client.query<{ source_id: string; owner_id: string }>(
      "SELECT source_id, owner_id FROM moviemo.merged_avatar_folders WHERE owner_id = $1 OR source_id = $1",
      [userId],
    );
    // 병합된 옛 ID를 정리해도 현 소유자의 사진은 지우지 않는다.
    if (rows.some(row => row.source_id === userId)) return [];
    return [userId, ...rows.map(row => row.source_id)];
  });
}

export async function previewAccountAvatars(userId: string, pool: DatabasePool): Promise<number> {
  const ownerId = z.uuid().parse(userId).toLowerCase();
  let count = 0;
  for (const folder of await ownedFolders(ownerId, pool)) {
    const { paths } = await readAccountAvatarPaths(folder);
    count += paths.length;
  }
  return count;
}

export async function deleteAccountAvatars(userId: string, pool: DatabasePool): Promise<number> {
  const ownerId = z.uuid().parse(userId).toLowerCase();
  let count = 0;
  for (const folder of await ownedFolders(ownerId, pool)) {
    count += await deleteFolder(folder);
  }
  await inTransaction(pool, client => client.query(
    "DELETE FROM moviemo.merged_avatar_folders WHERE owner_id = $1", [ownerId],
  ));
  return count;
}

async function deleteFolder(userId: string): Promise<number> {
  // Finish listing before removing anything so deletion cannot shift offset-based pages.
  const { accountFolder, bucket, paths } = await readAccountAvatarPaths(userId);
  for (let start = 0; start < paths.length; start += AVATAR_BATCH_SIZE) {
    const { error } = await bucket.remove(paths.slice(start, start + AVATAR_BATCH_SIZE));
    if (error) {
      throw new Error("프로필 사진 삭제에 실패했습니다. 같은 계정으로 다시 실행해 주세요.");
    }
  }
  const { data: remainingFiles, error } = await bucket.list(accountFolder, { limit: 1 });
  if (error || remainingFiles.length > 0) {
    throw new Error("프로필 사진 폴더가 비었는지 확인하지 못했습니다. 같은 계정으로 다시 실행해 주세요.");
  }
  return paths.length;
}
