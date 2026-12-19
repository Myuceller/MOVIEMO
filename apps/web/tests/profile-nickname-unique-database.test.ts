import assert from "node:assert/strict";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";

const uniqueNicknameMigration = "0017_unique_profile_display_name.sql";

function createPool(db: PGlite): DatabasePool {
  return {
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
}

async function createDatabaseBeforeUniqueNicknames(t: TestContext) {
  const db = new PGlite();
  t.after(() => db.close());
  const pool = createPool(db);
  const migrations = await loadMigrations(migrationsDirectory);
  const uniqueNickname = migrations.find(migration => migration.name === uniqueNicknameMigration);
  assert.ok(uniqueNickname, "0017 migration exists");
  await applyMigrations(pool, migrations.filter(migration => migration.name < uniqueNicknameMigration));
  return { db, pool, migrations };
}

async function readNicknames(db: PGlite) {
  const { rows } = await db.query<{ user_id: string; display_name: string }>("SELECT user_id, display_name FROM scenelog.profiles ORDER BY user_id");
  return Object.fromEntries(rows.map(row => [row.user_id, row.display_name]));
}

test("existing duplicate nicknames keep the oldest profile and the rest get a short code", async (t) => {
  const { db, pool, migrations } = await createDatabaseBeforeUniqueNicknames(t);
  await db.exec(`INSERT INTO scenelog.profiles (user_id, display_name, created_at) VALUES
    ('a-oldest', '고구마', now() - interval '3 days'),
    ('b-second', ' 고구마 ', now() - interval '2 days'),
    ('c-third', '${"가".repeat(30)}', now() - interval '2 days'),
    ('d-fourth', '${"가".repeat(30)}', now() - interval '1 day'),
    ('e-alone', 'Movie Fan', now())`);
  await applyMigrations(pool, migrations);
  const nicknames = await readNicknames(db);
  assert.equal(nicknames["a-oldest"], "고구마");
  assert.match(nicknames["b-second"], /^고구마 [0-9a-f]{8}$/);
  assert.equal(nicknames["c-third"], "가".repeat(30));
  assert.match(nicknames["d-fourth"], /^가{21} [0-9a-f]{8}$/);
  assert.equal(nicknames["e-alone"], "Movie Fan");
});

test("after the migration the database rejects renaming to a taken nickname", async (t) => {
  const { db, pool, migrations } = await createDatabaseBeforeUniqueNicknames(t);
  await applyMigrations(pool, migrations);
  await db.exec("INSERT INTO scenelog.profiles (user_id, display_name) VALUES ('a-owner', '고구마'), ('b-other', '감자')");
  await assert.rejects(
    db.query("UPDATE scenelog.profiles SET display_name = ' 고구마' WHERE user_id = 'b-other'"),
    (error: { code?: string; constraint?: string }) => error.code === "23505" && error.constraint === "profiles_display_name_unique_idx",
  );
  await db.query("UPDATE scenelog.profiles SET display_name = '고구마' WHERE user_id = 'a-owner'");
});

test("a new profile with a taken nickname is still created, with a short code after the name", async (t) => {
  const { db, pool, migrations } = await createDatabaseBeforeUniqueNicknames(t);
  await applyMigrations(pool, migrations);
  await db.exec("INSERT INTO scenelog.profiles (user_id, display_name) VALUES ('a-owner', '고구마')");
  await db.exec("INSERT INTO scenelog.profiles (user_id, display_name) VALUES ('b-newcomer', '고구마'), ('c-newcomer', '고구마')");
  const nicknames = await readNicknames(db);
  assert.equal(nicknames["a-owner"], "고구마");
  assert.match(nicknames["b-newcomer"], /^고구마 [0-9a-f]{8}$/);
  assert.match(nicknames["c-newcomer"], /^고구마 [0-9a-f]{8}$/);
  assert.notEqual(nicknames["b-newcomer"], nicknames["c-newcomer"]);
});
