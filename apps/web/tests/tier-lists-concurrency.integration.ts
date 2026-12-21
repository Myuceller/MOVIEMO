import assert from "node:assert/strict";
import { test } from "node:test";
import { Pool } from "pg";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import { createTierListRepository } from "../src/server/tier-lists/repository";
import { createArchiveRepository } from "../src/server/archive/repository";
import { ApiError } from "../src/server/http/errors";
import { normalizeMovie } from "../src/lib/archive-movies";
import { movies } from "../src/data/movies";

// This integration test only connects to an explicitly supplied local Unix socket.
const socketDirectory = process.env.SCENELOG_TIER_TEST_SOCKET;
test("parallel default creation, synchronization and edits remain consistent", { skip: !socketDirectory }, async (context) => {
  const pool = new Pool({ host: socketDirectory, database: "scenelog_tier_test", max: 8 });
  context.after(() => pool.end());
  const { rows } = await pool.query<{ schemaExists: boolean }>(
    `SELECT to_regnamespace('scenelog') IS NOT NULL
         OR to_regnamespace('moviemo') IS NOT NULL AS "schemaExists"`,
  );
  assert.equal(rows[0].schemaExists, false, "test database must be empty");
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  const lists = createTierListRepository(() => pool);
  const archive = createArchiveRepository(() => pool);
  const content = { title: "내 별점 티어표", visibility: "private" as const, ranks: [{ id: "S", name: "S" }], items: [] };

  const defaults = await Promise.all(Array.from({ length: 6 }, () => lists.createDefault("owner", content)));
  assert.equal(new Set(defaults.map((list) => list.id)).size, 1);
  assert.equal((await lists.mine("owner")).length, 1);
  const movie = normalizeMovie(movies[0]);
  await archive.writeLog("owner", { movie, log: { id: "first", movieId: movie.id, rating: 5, watchedOn: "", review: "", themes: {}, spoiler: false, createdAt: "2026-01-01T00:00:00Z" }, revision: 0 });
  const synchronized = await Promise.all(Array.from({ length: 6 }, () => lists.read(defaults[0].id, "owner")));
  assert.ok(synchronized.every((list) => list.items.length === 1 && list.revision === 1));

  const edits = await Promise.allSettled([
    lists.update("owner", defaults[0].id, { ...content, title: "첫 번째 편집", items: synchronized[0].items }, 1),
    lists.update("owner", defaults[0].id, { ...content, title: "두 번째 편집", items: synchronized[0].items }, 1),
  ]);
  assert.equal(edits.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = edits.find((result) => result.status === "rejected");
  assert.ok(rejected?.status === "rejected" && rejected.reason instanceof ApiError && rejected.reason.status === 409);
  assert.equal((await lists.read(defaults[0].id, "owner")).items.length, 1);
});
