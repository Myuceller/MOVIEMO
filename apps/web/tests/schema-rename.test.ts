import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, applyMigrationsInTransaction, findDatabaseSchemaProblem, loadMigrations } from "../src/server/db/migrate";
import { inTransaction } from "../src/server/db/transaction";
import type { DatabasePool } from "../src/server/db/pool";

const renameMigration = "0023_rename_moviemo_schema.sql";

async function prepareLegacyDatabase(t: TestContext) {
  const database = new PGlite();
  t.after(() => database.close());
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return database.query<T>(sql, values);
          const statements = await database.exec(sql);
          return { rows: (statements.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  const migrations = await loadMigrations(migrationsDirectory);
  const renameIndex = migrations.findIndex(migration => migration.name === renameMigration);
  assert.equal(renameIndex, 22);
  const beforeRename = migrations.slice(0, renameIndex);
  const afterRename = migrations.slice(0, renameIndex + 1);
  await applyMigrations(pool, beforeRename);
  await database.exec(`
    INSERT INTO scenelog.profiles(user_id, display_name) VALUES ('original', '감자');
    INSERT INTO scenelog.archive_owners(user_id, revision) VALUES ('original', 12);
    INSERT INTO scenelog.archive_movies(user_id, movie_id, position, metadata)
    VALUES ('original', '42', 0, '{"id":"42"}');
    INSERT INTO scenelog.watchlist(user_id, movie_id, position) VALUES ('original', '42', 0);
  `);
  return { database, pool, beforeRename, afterRename };
}

test("0023 keeps the same tables, data, access controls and profile triggers across the rename", async t => {
  const { database, pool, afterRename } = await prepareLegacyDatabase(t);
  await database.exec(`
    CREATE ROLE restricted_reader;
    GRANT USAGE ON SCHEMA scenelog TO restricted_reader;
    GRANT SELECT ON scenelog.watchlist TO restricted_reader;
  `);
  const tableIdentities = `
    SELECT oid, relname, relrowsecurity FROM pg_class
    WHERE relnamespace = to_regnamespace($1) AND relkind = 'r' ORDER BY relname`;
  const originalTables = await database.query(tableIdentities, ["scenelog"]);
  assert.deepEqual(await applyMigrations(pool, afterRename), [renameMigration]);
  assert.deepEqual(await applyMigrations(pool, afterRename), []);
  assert.equal(await findDatabaseSchemaProblem(database, afterRename, "exact"), undefined);
  assert.deepEqual((await database.query("SELECT to_regnamespace('scenelog') AS old_schema")).rows, [{ old_schema: null }]);
  assert.deepEqual((await database.query(tableIdentities, ["moviemo"])).rows, originalTables.rows);

  const archive = await database.query(`
    SELECT revision::int, movie_id FROM moviemo.archive_owners
    JOIN moviemo.watchlist USING (user_id) WHERE user_id = 'original'`);
  assert.deepEqual(archive.rows, [{ revision: 12, movie_id: "42" }]);
  await assert.rejects(
    database.query("INSERT INTO moviemo.watchlist(user_id, movie_id, position) VALUES ('original', 'missing', 1)"),
    { code: "23503" },
  );
  await database.exec("SET ROLE restricted_reader");
  assert.deepEqual((await database.query("SELECT * FROM moviemo.watchlist")).rows, []);
  const privileges = await database.query(`
    SELECT has_function_privilege('moviemo.make_profile_display_name_unique()', 'EXECUTE') AS can_execute`);
  assert.deepEqual(privileges.rows, [{ can_execute: false }]);
  await database.exec("RESET ROLE");

  await database.query("INSERT INTO moviemo.profiles(user_id, display_name) VALUES ('newcomer', '감자')");
  const profiles = await database.query<{ display_name: string; title_id: string }>(`
    SELECT display_name, title_id FROM moviemo.profiles
    JOIN moviemo.user_achievements USING (user_id) ORDER BY user_id`);
  assert.equal(profiles.rows.length, 2);
  assert.match(profiles.rows[0].display_name, /^감자 [0-9a-f]{8}$/);
  assert.equal(profiles.rows[0].title_id, "first-seat");
  assert.deepEqual(profiles.rows[1], { display_name: "감자", title_id: "first-seat" });
});

test("a later SQL error rolls back the rename, migration history and trigger bodies together", async t => {
  const { database, pool, beforeRename, afterRename } = await prepareLegacyDatabase(t);
  const brokenMigration = { name: "0024_failure.sql", sql: "SELECT 1 / 0" };
  await assert.rejects(applyMigrations(pool, [...afterRename, brokenMigration]), { code: "22012" });
  assert.equal(await findDatabaseSchemaProblem(database, beforeRename, "exact"), undefined);
  assert.deepEqual((await database.query("SELECT to_regnamespace('moviemo') AS new_schema")).rows, [{ new_schema: null }]);
  await database.query("INSERT INTO scenelog.profiles(user_id, display_name) VALUES ('second', '감자')");
  const titles = await database.query("SELECT title_id FROM scenelog.user_achievements WHERE user_id = 'second'");
  assert.deepEqual(titles.rows, [{ title_id: "first-seat" }]);
  assert.deepEqual(await applyMigrations(pool, afterRename), [renameMigration]);
});

test("old and new releases share one dataset until the temporary views are retired", async t => {
  const { database, pool, beforeRename, afterRename } = await prepareLegacyDatabase(t);
  const openViews = await readFile(join(migrationsDirectory, "../operations/0023_open_legacy_views.sql"), "utf8");
  const closeViews = await readFile(join(migrationsDirectory, "../operations/0023_close_legacy_views.sql"), "utf8");
  await assert.rejects(inTransaction(pool, client => client.query(closeViews)), /temporary schema/);
  assert.match(await findDatabaseSchemaProblem(database, afterRename, "allow-newer") ?? "", /필수 테이블/);
  await inTransaction(pool, async client => {
    await applyMigrationsInTransaction(client, afterRename);
    await client.query(openViews);
  });
  assert.equal(await findDatabaseSchemaProblem(database, beforeRename, "allow-newer"), undefined);
  assert.equal(await findDatabaseSchemaProblem(database, afterRename, "exact"), undefined);
  await assert.rejects(applyMigrations(pool, afterRename), /Both database schemas exist/);
  // SQL을 직접 적용하려 해도 임시 뷰가 투표자 원본을 계속 참조하지 않도록 차단한다.
  const anonymousPolls = await readFile(join(migrationsDirectory, "0024_anonymous_group_polls.sql"), "utf8");
  await assert.rejects(database.exec(anonymousPolls), /Retire the temporary 0023 views/);

  await database.exec(`
    INSERT INTO scenelog.profiles(user_id, display_name) VALUES ('guest', '감자')
      ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id;
    UPDATE scenelog.archive_owners SET revision = revision + 1 WHERE user_id = 'original';
    DELETE FROM moviemo.watchlist WHERE user_id = 'original';
  `);
  assert.deepEqual((await database.query("SELECT * FROM scenelog.watchlist")).rows, []);
  assert.deepEqual((await database.query("SELECT revision::int FROM moviemo.archive_owners")).rows, [{ revision: 13 }]);
  const titles = await database.query("SELECT title_id FROM moviemo.user_achievements WHERE user_id = 'guest'");
  assert.deepEqual(titles.rows, [{ title_id: "first-seat" }]);
  await database.exec("CREATE ROLE external_reader; SET ROLE external_reader");
  await assert.rejects(database.query("SELECT * FROM scenelog.profiles"), { code: "42501" });
  await database.exec("RESET ROLE");
  await inTransaction(pool, client => client.query(closeViews));
  assert.deepEqual(await applyMigrations(pool, afterRename), []);
  assert.match(await findDatabaseSchemaProblem(database, beforeRename, "allow-newer") ?? "", /필수 테이블/);
  assert.equal(await findDatabaseSchemaProblem(database, afterRename, "exact"), undefined);
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  assert.equal(await findDatabaseSchemaProblem(database, afterRename, "allow-newer"), undefined);
});
