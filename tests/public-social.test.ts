import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createPublicReader } from "../src/server/social/public-repository";
import type { DatabasePool } from "../src/server/db/pool";
import { ApiError } from "../src/server/http/errors";

test("anonymous reads expose only public records and never create an account", async t => {
  const engine = new PGlite(); t.after(() => engine.close());
  await engine.exec(`CREATE SCHEMA scenelog;
    CREATE TABLE scenelog.archive_owners(user_id text PRIMARY KEY, revision bigint NOT NULL, updated_at timestamptz NOT NULL);
    CREATE TABLE scenelog.profiles(user_id text PRIMARY KEY, display_name text, collection_visibility text, avatar_path text, equipped_title text);
    CREATE TABLE scenelog.viewing_logs(user_id text, id text, movie_id text, position int, rating_tenths int, review text, spoiler bool, created_at timestamptz);
    CREATE TABLE scenelog.archive_movies(user_id text, movie_id text, metadata jsonb);
    INSERT INTO scenelog.profiles VALUES ('public','공개 계정','public',NULL,''),('private','비공개 계정','private',NULL,''),('friends','친구 계정','friends',NULL,'');
    INSERT INTO scenelog.archive_owners SELECT user_id, 1, now() FROM scenelog.profiles;
    INSERT INTO scenelog.viewing_logs SELECT user_id,'log','1',0,40,'감상-' || user_id,false,'2026-12-08T00:00:00Z' FROM scenelog.profiles;
    INSERT INTO scenelog.archive_movies SELECT user_id,'1','{"id":"1","title":"영화"}'::jsonb FROM scenelog.profiles;`);
  const statements: string[] = [];
  const pool: DatabasePool = { async connect() { return { async query<T>(sql: string, values?: unknown[]) { statements.push(sql); return engine.query<T>(sql, values); }, release() {} }; } };
  const read = createPublicReader(() => pool);
  const result = await read({ q: "", page: 1 });
  assert.deepEqual(result.profiles.map(p => p.id), ['public']);
  assert.deepEqual(result.records.map(r => r.userId), ['public']);
  assert.equal(result.records[0].rating, 4);
  assert.ok(statements.every(sql => /^SELECT\b/.test(sql)));
  for (const id of ['private','friends','missing']) {
    await assert.rejects(read({ profile: id, q: "", page: 1 }), (error: unknown) => error instanceof ApiError && error.status === 404);
  }
  await engine.exec("UPDATE scenelog.profiles SET collection_visibility='private' WHERE user_id='public'");
  assert.equal((await read({ q: "", page: 1 })).records.length, 0);
  await assert.rejects(read({ profile: 'public', q: "", page: 1 }), (error: unknown) => error instanceof ApiError && error.status === 404);
});

test("public read failures return a safe error and release the database client", async () => {
  let released = false;
  const read = createPublicReader(() => ({ async connect() { return { async query() { throw new Error('private connection secret'); }, release() { released = true; } }; } }));
  await assert.rejects(read({ q: "", page: 1 }), (error: unknown) => error instanceof ApiError && error.status === 503 && !error.message.includes('secret'));
  assert.equal(released, true);
});
