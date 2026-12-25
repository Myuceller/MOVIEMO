import { loadEnvConfig } from "@next/env";
import { webDirectory } from "./workspace-paths";
import { getDatabasePool } from "../src/server/db/pool";
import { reviewKakaoUnlinks } from "../src/server/auth/kakao-unlink-review";

const usage = "npm run account:unlink -- --pending 또는 npm run account:unlink -- <회원 UUID> --acknowledge";

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args[0] === "--help") {
    console.log(usage);
    return;
  }
  loadEnvConfig(webDirectory, process.env.NODE_ENV !== "production", { info() {}, error() {} });
  const pool = getDatabasePool();
  try {
    console.log(JSON.stringify(await reviewKakaoUnlinks(pool, args), null, 2));
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error("연결 해제 검토 명령에 실패했습니다. DB 연결과 권한, 입력값을 확인하세요.", usage);
  process.exitCode = 1;
});
