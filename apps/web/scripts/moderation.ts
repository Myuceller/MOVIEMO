import { loadEnvConfig } from "@next/env";
import { webDirectory } from "./workspace-paths";
import { getDatabasePool } from "../src/server/db/pool";
import { runModerationCommand } from "../src/server/moderation/operator";

const usage = `운영자 전용 명령 (MODERATION_OPERATOR_ID와 DATABASE_URL 필요)
  pending | inspect <신고 UUID> | restrictions
  resolve|dismiss|restrict|restore <신고 UUID> --apply
  purge --apply`;

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args[0] === "--help") {
    console.log(usage);
    return;
  }

  loadEnvConfig(webDirectory, process.env.NODE_ENV !== "production", { info() {}, error() {} });
  const pool = getDatabasePool();
  try {
    const result = await runModerationCommand(pool, process.env.MODERATION_OPERATOR_ID, args);
    // 신고 내용을 제어 문자가 이스케이프된 JSON으로만 표시한다.
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error("명령을 완료하지 못했습니다. 입력값과 대상 상태, DB 연결 및 권한을 확인하세요.", usage);
  process.exitCode = 1;
});
