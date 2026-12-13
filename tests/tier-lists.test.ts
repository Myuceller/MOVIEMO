import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { resolve } from "node:path";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createTierListRepository } from "../src/server/tier-lists/repository";
import { tierListContentSchema } from "../src/server/tier-lists/schema";
import { ApiError } from "../src/server/http/errors";
import { normalizeMovie } from "../src/lib/archive-movies";
import { movies } from "../src/data/movies";
import type { TierListContent } from "../src/types/tier-list";

const content: TierListContent = {
  title: "2026 한국영화",
  visibility: "private",
  ranks: [{ id: "favorite", name: "최고" }, { id: "good", name: "좋아요" }],
  items: [{ movie: normalizeMovie(movies[0]), rankId: "favorite" }],
};
const denied = (error: unknown) => error instanceof ApiError && [404, 409].includes(error.status);

test("tier list validation rejects duplicate movies, invalid ranks and blank names", () => {
  assert.equal(tierListContentSchema.safeParse(content).success, true);
  assert.equal(tierListContentSchema.safeParse({ ...content, ranks: [{ id: "a", name: " " }] }).success, false);
  assert.equal(tierListContentSchema.safeParse({ ...content, items: [...content.items, ...content.items] }).success, false);
  assert.equal(tierListContentSchema.safeParse({ ...content, items: [{ ...content.items[0], rankId: "missing" }] }).success, false);
});

test("tier lists persist independently and enforce sharing and revision permissions", async (context) => {
  const engine = new PGlite();
  context.after(() => engine.close());
  const pool: DatabasePool = { async connect() { return { async query<T>(sql: string, values?: unknown[]) { if (values) return engine.query<T>(sql, values); const results = await engine.exec(sql); return { rows: (results.at(-1)?.rows ?? []) as T[] }; }, release() {} }; } };
  await applyMigrations(pool, await loadMigrations(resolve("db/migrations")));
  const repository = createTierListRepository(() => pool);
  let first = await repository.create("owner", content);
  const second = await repository.create("owner", { ...content, title: "2026 외국영화", items: [{ ...content.items[0], rankId: "good" }] });
  assert.equal((await repository.mine("owner")).length, 2);
  assert.equal((await repository.read(first.id, "owner")).items[0].rankId, "favorite");
  assert.equal((await repository.read(second.id, "owner")).items[0].rankId, "good");
  await assert.rejects(repository.read(first.id, null), denied);
  await assert.rejects(repository.update("other", first.id, content, first.revision), denied);
  await engine.query("INSERT INTO scenelog.profiles(user_id, display_name) VALUES ('friend', '친구')");
  await engine.query("INSERT INTO scenelog.friendships(requester_id, recipient_id, status) VALUES ('friend', 'owner', 'pending')");
  first = await repository.update("owner", first.id, { ...content, visibility: "friends" }, first.revision);
  await assert.rejects(repository.read(first.id, "friend"), denied);
  await engine.query("UPDATE scenelog.friendships SET status='accepted'");
  assert.equal((await repository.read(first.id, "friend")).title, content.title);
  await assert.rejects(repository.read(first.id, null), denied);
  first = await repository.update("owner", first.id, { ...content, visibility: "public", ranks: [{ id: "good", name: "다시 볼 영화" }], items: [{ ...content.items[0], rankId: null }] }, first.revision);
  assert.equal((await repository.read(first.id, null)).ranks[0].name, "다시 볼 영화");
  assert.equal((await repository.read(first.id, null)).items[0].rankId, null);
  await assert.rejects(repository.update("owner", first.id, content, 0), denied);
  await repository.remove("owner", first.id, first.revision);
  await assert.rejects(repository.read(first.id, "owner"), denied);
  assert.equal((await repository.read(second.id, "owner")).id, second.id);
});
