import { loadEnvConfig } from "@next/env";
import { webDirectory } from "./workspace-paths";
import { z } from "zod";
import { requireDeletedAuthUser } from "../src/server/account-cleanup/auth";
import { deleteAccountData, previewAccountDataCleanup } from "../src/server/account-cleanup/database";
import { finishAccountCleanup, listPendingCleanups } from "../src/server/account-cleanup/pending";
import { deleteAccountAvatars, previewAccountAvatars } from "../src/server/account-cleanup/storage";
import { getDatabasePool } from "../src/server/db/pool";
import { getSupabaseAdmin } from "../src/server/supabase/storage";

const usage = "사용법: npm run account:cleanup -- --pending 또는 npm run account:cleanup -- <탈퇴한 사용자 UUID> [--apply]";

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") {
    console.log(usage, "\n기본은 미리보기입니다. --apply를 추가하면 정리합니다.");
    return;
  }
  loadEnvConfig(webDirectory, process.env.NODE_ENV !== "production", { info() {}, error() {} });
  if (args.length === 1 && args[0] === "--pending") {
    const pool = getDatabasePool();
    try {
      console.table(await listPendingCleanups(pool));
    } finally {
      await pool.end();
    }
    return;
  }
  const userId = z.uuid().safeParse(args[0]);
  const shouldDelete = args[1] === "--apply";
  if (!userId.success || args.length !== (shouldDelete ? 2 : 1)) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }

  const deletedUserId = userId.data.toLowerCase();
  try {
    await requireDeletedAuthUser(getSupabaseAdmin().auth.admin, deletedUserId);
  } catch {
    console.error("정리를 중단했습니다. 대상 프로젝트, Auth 탈퇴 여부, 관리자 키와 연결 상태를 확인하세요.");
    process.exitCode = 1;
    return;
  }

  const pool = getDatabasePool();
  try {
    const databaseSummary = shouldDelete
      ? await deleteAccountData(pool, deletedUserId)
      : await previewAccountDataCleanup(pool, deletedUserId);
    console.log(shouldDelete ? "DB에서 정리한 대상" : "DB 정리 미리보기", JSON.stringify(databaseSummary));
    try {
      const avatarCount = shouldDelete
        ? await deleteAccountAvatars(deletedUserId, pool)
        : await previewAccountAvatars(deletedUserId, pool);
      console.log(shouldDelete ? "정리한 프로필 사진 수" : "정리할 프로필 사진 수", avatarCount);
    } catch {
      const stage = shouldDelete ? "DB 정리 완료. 프로필 사진 정리 미완료." : "프로필 사진 미리보기 실패.";
      console.error(stage, "profile-avatars 버킷과 권한을 확인하고 같은 명령을 다시 실행하세요.");
      process.exitCode = 1;
      return;
    }
    if (shouldDelete) await finishAccountCleanup(pool, deletedUserId);
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error("DB 정리를 확인하지 못했습니다. DB 연결 대상, Auth 계정 상태, 권한과 마이그레이션을 확인하세요.");
  process.exitCode = 1;
});
