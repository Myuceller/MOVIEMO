import assert from "node:assert/strict";
import { test } from "node:test";
import { createCleanupDatabase } from "./cleanup-database";
import { createPublicReader } from "../src/server/social/public-repository";
import type { DatabasePool } from "../src/server/db/pool";
import { ApiError } from "../src/server/http/errors";

test("anonymous reads expose only public records and never create an account", async t => {
  const { db: engine } = await createCleanupDatabase(t);
  await engine.exec(`
    INSERT INTO moviemo.profiles (user_id, display_name, collection_visibility) VALUES
      ('public','공개 계정','public'), ('private','비공개 계정','private'), ('friends','친구 계정','friends');
    INSERT INTO moviemo.archive_owners (user_id) SELECT user_id FROM moviemo.profiles;
    INSERT INTO moviemo.archive_movies (user_id, movie_id, position, metadata)
      SELECT user_id, '1', 0, '{"id":"1","title":"영화"}'::jsonb FROM moviemo.profiles;
    INSERT INTO moviemo.viewing_logs (user_id, id, movie_id, position, rating_tenths, review, spoiler, created_at)
      SELECT user_id, 'log', '1', 0, 40, '감상-' || user_id, false, '2026-12-08T00:00:00Z' FROM moviemo.profiles;`);
  const statements: string[] = [];
  const pool: DatabasePool = { async connect() { return { async query<T>(sql: string, values?: unknown[]) { statements.push(sql); return engine.query<T>(sql, values); }, release() {} }; } };
  const read = createPublicReader(() => pool);
  const result = await read({ q: "", page: 1 });
  assert.deepEqual(result.profiles, []);
  const publicProfile = await read({ profile: "public", q: "" });
  assert.deepEqual(publicProfile.profiles.map(profile => profile.id), ["public"]);
  assert.deepEqual(result.records.map(r => r.userId), ['public']);
  assert.equal(result.records[0].rating, 4);
  assert.ok(statements.every(sql => /^SELECT\b/.test(sql)));
  for (const id of ['private','friends','missing']) {
    await assert.rejects(read({ profile: id, q: "", page: 1 }), (error: unknown) => error instanceof ApiError && error.status === 404);
  }
  await engine.exec("UPDATE moviemo.profiles SET collection_visibility='private' WHERE user_id='public'");
  assert.equal((await read({ q: "", page: 1 })).records.length, 0);
  await assert.rejects(read({ profile: 'public', q: "", page: 1 }), (error: unknown) => error instanceof ApiError && error.status === 404);
});

test("public read failures return a safe error and release the database client", async () => {
  let released = false;
  const read = createPublicReader(() => ({ async connect() { return { async query() { throw new Error('private connection secret'); }, release() { released = true; } }; } }));
  await assert.rejects(read({ q: "", page: 1 }), (error: unknown) => error instanceof ApiError && error.status === 503 && !error.message.includes('secret'));
  assert.equal(released, true);
});
