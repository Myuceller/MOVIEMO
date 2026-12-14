import { loadEnvConfig } from "@next/env";
import { resolve } from "node:path";
import { getDatabasePool } from "../src/server/db/pool";
import { applyMigrations, findDatabaseSchemaProblem, loadMigrations } from "../src/server/db/migrate";

async function main() {
  const command = process.argv[2];
  if (command !== "check" && command !== "check-deployment" && command !== "migrate") throw new Error("Unknown database command.");
  // Deployment reads only the runner environment populated from the Vercel Production file.
  if (command !== "check-deployment") {
    loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", { info() {}, error() {} });
  }
  if (command === "migrate" && process.env.DATABASE_MIGRATION_URL?.trim()) {
    process.env.DATABASE_URL = process.env.DATABASE_MIGRATION_URL;
  }
  if (!process.env.DATABASE_URL?.trim()) {
    console.error("DATABASE_URL을 설정한 뒤 다시 실행하세요.");
    process.exitCode = 1;
    return;
  }
  const pool = getDatabasePool();
  try {
    const migrations = await loadMigrations(resolve("db/migrations"));
    if (command === "migrate") {
      const completed = await applyMigrations(pool, migrations);
      console.log(completed.length ? `마이그레이션 완료: ${completed.join(", ")}` : "DB 스키마가 최신입니다.");
    } else {
      const historyPolicy = command === "check-deployment" ? "allow-newer" : "exact";
      const problem = await findDatabaseSchemaProblem(pool, migrations, historyPolicy);
      if (problem) {
        console.error(problem);
        process.exitCode = 1;
      } else {
        console.log("PostgreSQL 연결·기본 테이블·마이그레이션 이력 확인 완료.");
      }
    }
  } finally { await pool.end(); }
}

main().catch((error: unknown) => {
  // PG errors may contain a hostname, username, connection string or SQL data.
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  const message = error instanceof Error ? error.message : "";
  const hints: Record<string, string> = {
    "28P01": "DB 비밀번호 인증 실패. DATABASE_URL의 비밀번호와 URL 인코딩을 확인하세요.",
    "28000": "DB 인증 실패. 연결 계정과 프로젝트 설정을 확인하세요.",
    "42501": "DB 권한 부족. 해당 작업에 사용하는 연결 계정의 권한을 확인하세요.",
    "ENOTFOUND": "DB 호스트를 찾지 못했습니다. 연결 주소와 네트워크를 확인하세요.",
    "SELF_SIGNED_CERT_IN_CHAIN": "DB 인증서를 검증하지 못했습니다. 신뢰할 CA 인증서를 확인하세요.",
    "ERR_TLS_CERT_ALTNAME_INVALID": "DB 인증서와 연결 호스트가 일치하지 않습니다.",
    "ETIMEDOUT": "DB 연결 시간이 초과되었습니다. 프로젝트 상태와 네트워크를 확인하세요.",
  };
  if (hints[code]) console.error(hints[code]);
  else if (/SASL.*signature|password authentication failed/i.test(message)) console.error("DB 비밀번호 인증 실패. DATABASE_URL의 비밀번호와 URL 인코딩을 확인하세요.");
  else if (/tenant or user not found/i.test(message)) console.error("Pooler 계정을 찾지 못했습니다. Connect에서 복사한 주소와 사용자 이름을 확인하세요.");
  console.error("DB 작업 실패. 연결 URL·네트워크·권한과 마이그레이션 파일 변경 여부를 확인하세요. 상세 안내: docs/database.md");
  process.exitCode = 1;
});
