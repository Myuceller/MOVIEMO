import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory, repositoryRoot } from "../scripts/workspace-paths";
import { applyMigrations, findDatabaseSchemaProblem, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";

test("read-only deployment check requires the release history and accepts later migrations on rollback", async t => {
  const database = new PGlite();
  t.after(() => database.close());
  const migrations = await loadMigrations(migrationsDirectory);
  const release = migrations.slice(0, 2);
  const migratedRelease = migrations.slice(0, 3);
  assert.match(await findDatabaseSchemaProblem(database, release, "allow-newer") ?? "", /필수 테이블/);

  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return database.query<T>(sql, values);
          const statements = await database.exec(sql);
          return { rows: statements.at(-1)?.rows as T[] };
        },
        release() {},
      };
    },
  };
  await applyMigrations(pool, migratedRelease);
  await database.exec("BEGIN READ ONLY");
  assert.equal(await findDatabaseSchemaProblem(database, migratedRelease, "exact"), undefined);
  assert.equal(await findDatabaseSchemaProblem(database, migratedRelease, "allow-newer"), undefined);
  assert.equal(await findDatabaseSchemaProblem(database, release, "allow-newer"), undefined);
  assert.match(await findDatabaseSchemaProblem(database, release, "exact") ?? "", /이력/);

  const missing = await findDatabaseSchemaProblem(database, migrations.slice(0, 4), "allow-newer");
  assert.ok(missing?.includes(migrations[3].name));
  const edited = [{ ...release[0], sql: release[0].sql + "\n-- edited" }, release[1]];
  assert.match(await findDatabaseSchemaProblem(database, edited, "allow-newer") ?? "", /체크섬/);
  const unexpectedOlderMigration = [migratedRelease[0], migratedRelease[2]];
  assert.match(await findDatabaseSchemaProblem(database, unexpectedOlderMigration, "allow-newer") ?? "", /이력/);
  await database.exec("COMMIT");

  for (const extraName of ["0003_zzz_fork.sql", "unknown-history-entry"]) {
    await database.query("INSERT INTO scenelog.schema_migrations (name, checksum) VALUES ($1, 'test')", [extraName]);
    assert.match(await findDatabaseSchemaProblem(database, migratedRelease, "allow-newer") ?? "", /이력/);
    await database.query("DELETE FROM scenelog.schema_migrations WHERE name = $1", [extraName]);
  }

  await database.exec("CREATE ROLE deployment_reader; GRANT USAGE ON SCHEMA scenelog TO deployment_reader; SET ROLE deployment_reader");
  await assert.rejects(findDatabaseSchemaProblem(database, release, "allow-newer"), { code: "42501" });
  await database.exec("RESET ROLE");
});

test("only main stages a production build and rechecks the commit before promoting it", async () => {
  const workflow = await readFile(join(repositoryRoot, ".github/workflows/ci-cd.yml"), "utf8");
  const [checks, deploy] = workflow.split("\n  deploy:\n");
  assert.doesNotMatch(checks, /check-deployment\b|vercel deploy|vercel promote|promote-vercel/);
  assert.match(deploy, /needs: checks/);
  assert.match(deploy, /if: github\.ref == 'refs\/heads\/main' && github\.event_name != 'pull_request'/);
  const commands = [
    "vercel deploy --prod --skip-domain",
    'echo "url=$deployment_url" >> "$GITHUB_OUTPUT"',
    'gh api "repos/$GITHUB_REPOSITORY/git/ref/heads/main"',
    'if [ "$latest_sha" != "$GITHUB_SHA" ]',
    "exit 1",
    "DEPLOYMENT_URL: ${{ steps.stage.outputs.url }}",
    "node scripts/promote-vercel.mjs",
  ];
  let previousIndex = -1;
  for (const command of commands) {
    const index = deploy.indexOf(command, previousIndex + 1);
    assert.ok(index > previousIndex, `Missing or out of order: ${command}`);
    previousIndex = index;
  }
  assert.doesNotMatch(deploy, /continue-on-error: true|db:migrate|vercel pull|vercel promote|--prebuilt|--no-wait/);
});

test("deployment command fails closed without the runtime DATABASE_URL and keeps credentials private", () => {
  const command = ["--conditions=react-server", "--import", "tsx", "apps/web/scripts/db.ts", "check-deployment"];
  const result = spawnSync(process.execPath, command, {
    cwd: repositoryRoot,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "production",
      TSX_TSCONFIG_PATH: "apps/web/tsconfig.json",
      DATABASE_URL: " ",
      DATABASE_MIGRATION_URL: "never-print-this-admin-secret",
    },
    encoding: "utf8",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DATABASE_URL/);
  assert.doesNotMatch(result.stdout + result.stderr, /never-print-this/);
});
