import { loadEnvConfig } from "@next/env";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { migrationsDirectory, webDirectory } from "./workspace-paths";
import { getDatabasePool, type DatabasePool } from "../src/server/db/pool";
import { applyMigrations, applyMigrationsInTransaction, findDatabaseSchemaProblem, loadMigrations, type Migration } from "../src/server/db/migrate";
import { inTransaction } from "../src/server/db/transaction";
import { formatDatabaseFailure, type DatabaseStage } from "./db-diagnostics";

async function migrateDuringSchemaRollout(pool: DatabasePool, migrations: Migration[]) {
  const views = await readFile(join(migrationsDirectory, "../operations/0023_open_legacy_views.sql"), "utf8");
  // 임시 뷰가 필요한 0022 → 0023 전환만 처리하고 이후 변경은 뷰 정리 뒤에 적용한다.
  const renameMigration = "0023_rename_moviemo_schema.sql";
  const rolloutMigrations = migrations.filter((migration) => migration.name <= renameMigration);
  return inTransaction(pool, async client => {
    await client.query("SET LOCAL lock_timeout = '3s'");
    const completed = await applyMigrationsInTransaction(client, rolloutMigrations);
    if (completed.length !== 1 || completed[0] !== renameMigration) {
      throw new Error("The rolling upgrade requires an existing 0022 database and only migration 0023.");
    }
    await client.query(views);
    return completed;
  });
}

function reportDatabaseFailure(stage: DatabaseStage, error: unknown) {
  for (const line of formatDatabaseFailure(stage, error)) {
    console.error(line);
  }
  process.exitCode = 1;
}

async function main() {
  const command = process.argv[2];
  const isRollingUpgrade = command === "migrate" && process.argv[3] === "--keep-legacy-views" && process.argv.length === 4;
  if (!isRollingUpgrade && (process.argv.length !== 3 || !["check", "check-deployment", "migrate"].includes(command))) {
    console.error("DB 작업 실패 [stage=command-validation, code=INVALID_COMMAND]");
    console.error("check, check-deployment, migrate 중 하나를 사용하세요.");
    process.exitCode = 1;
    return;
  }

  let stage: DatabaseStage = "load-environment";
  let pool: ReturnType<typeof getDatabasePool> | undefined;
  try {
    // Deployment uses only the environment injected into the Vercel build.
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
      const completed = isRollingUpgrade
        ? await migrateDuringSchemaRollout(pool, migrations)
        : await applyMigrations(pool, migrations);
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
