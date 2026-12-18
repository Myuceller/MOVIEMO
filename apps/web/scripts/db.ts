import { loadEnvConfig } from "@next/env";
import { migrationsDirectory, webDirectory } from "./workspace-paths";
import { getDatabasePool } from "../src/server/db/pool";
import { applyMigrations, findDatabaseSchemaProblem, loadMigrations } from "../src/server/db/migrate";
import { formatDatabaseFailure, type DatabaseStage } from "./db-diagnostics";

function reportDatabaseFailure(stage: DatabaseStage, error: unknown) {
  for (const line of formatDatabaseFailure(stage, error)) {
    console.error(line);
  }
  process.exitCode = 1;
}

async function main() {
  const command = process.argv[2];
  if (command !== "check" && command !== "check-deployment" && command !== "migrate") {
    console.error("DB 작업 실패 [stage=command-validation, code=INVALID_COMMAND]");
    console.error("check, check-deployment, migrate 중 하나를 사용하세요.");
    process.exitCode = 1;
    return;
  }

  let stage: DatabaseStage = "load-environment";
  let pool: ReturnType<typeof getDatabasePool> | undefined;
  try {
    // Deployment reads only the runner environment populated from the Vercel Production file.
    if (command !== "check-deployment") {
      loadEnvConfig(webDirectory, process.env.NODE_ENV !== "production", { info() {}, error() {} });
    }
    if (command === "migrate" && process.env.DATABASE_MIGRATION_URL?.trim()) {
      process.env.DATABASE_URL = process.env.DATABASE_MIGRATION_URL;
    }

    stage = "connection-config";
    if (!process.env.DATABASE_URL?.trim()) {
      console.error("DB 작업 실패 [stage=connection-config, code=DATABASE_NOT_CONFIGURED]");
      console.error("DATABASE_URL을 설정한 뒤 다시 실행하세요.");
      process.exitCode = 1;
      return;
    }
    pool = getDatabasePool();

    stage = "load-migrations";
    const migrations = await loadMigrations(migrationsDirectory);

    // Pool 생성은 지연 연결이므로 스키마 검사 전에 연결 자체의 오류를 구분한다.
    // 검사할 파일이 없는 경우에는 기존 스키마 검사의 안내를 먼저 반환한다.
    if (command === "migrate" || migrations.length > 0) {
      stage = "connect";
      const client = await pool.connect();
      client.release();
    }

    if (command === "migrate") {
      stage = "apply-migrations";
      const completed = await applyMigrations(pool, migrations);
      console.log(
        completed.length ? `마이그레이션 완료: ${completed.join(", ")}` : "DB 스키마가 최신입니다.",
      );
    } else {
      stage = "check-schema";
      const historyPolicy = command === "check-deployment" ? "allow-newer" : "exact";
      const problem = await findDatabaseSchemaProblem(pool, migrations, historyPolicy);
      if (problem) {
        console.error("DB 작업 실패 [stage=check-schema, code=SCHEMA_MISMATCH]");
        console.error(problem);
        process.exitCode = 1;
      } else {
        console.log("PostgreSQL 연결·기본 테이블·마이그레이션 이력 확인 완료.");
      }
    }
  } catch (error) {
    reportDatabaseFailure(stage, error);
  } finally {
    if (pool) {
      try {
        await pool.end();
      } catch (error) {
        reportDatabaseFailure("close-pool", error);
      }
    }
  }
}

void main();
