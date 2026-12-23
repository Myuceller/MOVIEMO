import type { TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";

export async function createCleanupDatabase(t: TestContext, { enableAuthTriggers = false } = {}) {
  const db = new PGlite();
  t.after(() => db.close());
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return db.query<T>(sql, values);
          const statements = await db.exec(sql);
          return { rows: (statements.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  const createAuth = "CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, deleted_at timestamptz, is_anonymous boolean DEFAULT false)";
  if (enableAuthTriggers) await db.exec(createAuth);
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  if (!enableAuthTriggers) await db.exec(createAuth);
  return { pool, db };
}
