import "server-only";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseClient, DatabasePool } from "./pool";
import { inTransaction } from "./transaction";

export interface Migration { name: string; sql: string }

const migrationFilename = /^\d{4}_[a-z0-9_]+\.sql$/;

export async function loadMigrations(directory: string): Promise<Migration[]> {
  const names = (await readdir(directory)).filter((name) => migrationFilename.test(name)).sort();
  return Promise.all(names.map(async (name) => ({ name, sql: await readFile(join(directory, name), "utf8") })));
}

function migrationChecksum(sql: string): string {
  return createHash("sha256").update(sql).digest("hex");
}

/** Deployment can use a newer DB if its history starts with every migration in this release. */
export async function findDatabaseSchemaProblem(
  database: Pick<DatabaseClient, "query">,
  migrations: Migration[],
  historyPolicy: "exact" | "allow-newer",
): Promise<string | undefined> {
  if (migrations.length === 0) return "검사할 마이그레이션 파일이 없습니다. 배포 소스를 확인하세요.";
  const tables = await database.query<{ ready: boolean }>(`SELECT
    to_regclass('scenelog.schema_migrations') IS NOT NULL AND
    to_regclass('scenelog.archive_owners') IS NOT NULL AND
    to_regclass('scenelog.archive_movies') IS NOT NULL AND
    to_regclass('scenelog.viewing_logs') IS NOT NULL AND
    to_regclass('scenelog.watchlist') IS NOT NULL AS ready`);
  if (!tables.rows[0].ready) return "필수 테이블이 없습니다. DB 연결 대상과 적용 이력을 확인하세요.";

  const applied = await database.query<{ name: string; checksum: string }>("SELECT name, checksum FROM scenelog.schema_migrations");
  const checksumsByName = new Map(applied.rows.map(({ name, checksum }) => [name, checksum]));
  for (const { name, sql } of migrations) {
    if (!checksumsByName.has(name)) return `DB에 필요한 마이그레이션이 없습니다: ${name}`;
    if (checksumsByName.get(name) !== migrationChecksum(sql)) return `마이그레이션 체크섬이 일치하지 않습니다: ${name}`;
    checksumsByName.delete(name);
  }
  // loadMigrations sorts by four-digit version. A different file at the same version is a fork.
  const lastRequiredVersion = migrations[migrations.length - 1].name.slice(0, 4);
  for (const extraName of checksumsByName.keys()) {
    if (historyPolicy === "exact" || !migrationFilename.test(extraName) || extraName.slice(0, 4) <= lastRequiredVersion) {
      return "DB에 현재 코드의 이력과 일치하지 않는 마이그레이션이 있습니다. 적용 순서와 코드 버전을 확인하세요.";
    }
  }
}

/** A transaction lock allows two developers to run migrations safely at once. */
export async function applyMigrations(pool: DatabasePool, migrations: Migration[]): Promise<string[]> {
  return inTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(1935893870)");
    await client.query("CREATE SCHEMA IF NOT EXISTS scenelog");
    await client.query(`CREATE TABLE IF NOT EXISTS scenelog.schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const applied = await client.query<{ name: string; checksum: string }>("SELECT name, checksum FROM scenelog.schema_migrations ORDER BY name");
    const known = new Map(applied.rows.map((row) => [row.name, row.checksum]));
    const available = new Set(migrations.map((migration) => migration.name));
    if (applied.rows.some((row) => !available.has(row.name))) throw new Error("Migration history is ahead of this checkout. Pull the latest code first.");
    const completed: string[] = [];
    for (const { name, sql } of migrations) {
      const checksum = migrationChecksum(sql);
      if (known.has(name)) {
        if (known.get(name) !== checksum) throw new Error("An applied migration was modified. Restore it and add a new migration instead.");
        continue;
      }
      if (applied.rows.some((row) => row.name > name)) throw new Error("A migration was added out of order. Add it after the latest applied migration.");
      await client.query(sql);
      await client.query("INSERT INTO scenelog.schema_migrations (name, checksum) VALUES ($1, $2)", [name, checksum]);
      completed.push(name);
    }
    return completed;
  });
}
