import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { DatabaseClient } from "../src/server/db/pool";
import { createPublicListTitleReader, getPublicListTitle } from "../src/server/share-preview";
import { createCleanupDatabase } from "./cleanup-database";

test("잘못된 공유 주소는 DB에 연결하지 않는다", async context => {
  const getPool = context.mock.fn(() => {
    throw new Error("예상하지 않은 DB 연결");
  });
  const readTitle = createPublicListTitleReader(getPool);
  assert.equal(await readTitle("lists", "invalid"), null);
  assert.equal(await readTitle("tier-lists", randomUUID() + "?private=1"), null);
  assert.equal(getPool.mock.callCount(), 0);
  assert.equal(await getPublicListTitle("tier-lists", "invalid"), null);
});

test("연결 또는 조회에 실패하면 오류를 노출하지 않고 사용한 연결을 정리한다", async context => {
  const unavailable = createPublicListTitleReader(() => ({
    async connect() {
      throw new Error("연결 실패");
    },
  }));
  assert.equal(await unavailable("lists", randomUUID()), null);

  const release = context.mock.fn();
  const readTitle = createPublicListTitleReader(() => ({
    async connect() {
      return {
        async query() {
          throw new Error("조회 실패");
        },
        release,
      };
    },
  }));
  assert.equal(await readTitle("tier-lists", randomUUID()), null);
  assert.equal(release.mock.callCount(), 1);
});

test("미리보기 대기 시간이 지난 뒤 연결되면 조회를 생략하고 연결을 반환한다", async context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const connection = Promise.withResolvers<DatabaseClient>();
  const readTitle = createPublicListTitleReader(() => ({ connect: () => connection.promise }));
  const preview = readTitle("lists", randomUUID());
  context.mock.timers.tick(1_500);
  assert.equal(await preview, null);

  const query = context.mock.fn(async () => ({ rows: [] }));
  const release = context.mock.fn();
  connection.resolve({ query, release });
  await connection.promise;
  assert.equal(query.mock.callCount(), 0);
  assert.equal(release.mock.callCount(), 1);
  assert.notEqual(release.mock.calls[0].arguments[0], true);
});

test("연결을 받은 직후 미리보기를 취소하면 제목을 조회하지 않는다", async context => {
  const controller = new AbortController();
  const query = context.mock.fn(async () => ({ rows: [] }));
  const release = context.mock.fn();
  const readTitle = createPublicListTitleReader(() => ({
    async connect() {
      return { query, release };
    },
  }));
  const preview = readTitle("lists", randomUUID(), controller.signal);
  controller.abort();
  assert.equal(await preview, null);
  assert.equal(query.mock.callCount(), 0);
  assert.equal(release.mock.callCount(), 1);
});

test("연결과 조회에 하나의 제한 시간을 적용하고 실행 중인 연결은 한 번만 폐기한다", async context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const connection = Promise.withResolvers<DatabaseClient>();
  const started = Promise.withResolvers<void>();
  const query = Promise.withResolvers<{ rows: never[] }>();
  const release = context.mock.fn();
  const readTitle = createPublicListTitleReader(() => ({ connect: () => connection.promise }));
  const preview = readTitle("tier-lists", randomUUID());
  context.mock.timers.tick(1_000);
  connection.resolve({
    query() {
      started.resolve();
      return query.promise;
    },
    release,
  });
  await started.promise;
  context.mock.timers.tick(500);
  assert.equal(await preview, null);
  assert.deepEqual(release.mock.calls[0].arguments, [true]);
  query.resolve({ rows: [] });
  await query.promise;
  assert.equal(release.mock.callCount(), 1);
});

test("비회원 미리보기는 공개 리스트와 기본 티어표에서 제목 열만 읽고 접근 변경을 즉시 반영한다", async context => {
  const { db, pool } = await createCleanupDatabase(context);
  const readTitle = createPublicListTitleReader(() => pool);
  const ownerId = randomUUID();
  const listId = randomUUID();
  await db.query(
    `INSERT INTO moviemo.profiles(user_id, display_name, collection_visibility)
     VALUES ($1, '작성자', 'private')`,
    [ownerId],
  );
  await db.query(
    `INSERT INTO moviemo.film_lists(id, owner_id, title, description, visibility, items)
     VALUES ($1, $2, '다시 볼 영화', '목록 설명', 'public', '[{"note":"영화별 메모"}]')`,
    [listId, ownerId],
  );
  await db.query(
    `INSERT INTO moviemo.tier_lists(id, owner_id, title, visibility, is_default, ranks)
     VALUES ($1, $2, '올해의 영화', 'public', true, '[]')`,
    [listId, ownerId],
  );

  async function assertHidden() {
    assert.equal(await readTitle("lists", listId), null);
    assert.equal(await readTitle("tier-lists", listId), null);
  }

  const query = context.mock.method(db, "query");
  await db.exec("BEGIN READ ONLY");
  try {
    assert.equal(await readTitle("lists", listId), "다시 볼 영화");
    assert.equal(await readTitle("tier-lists", listId), "올해의 영화");
    assert.equal(query.mock.callCount(), 2);
    for (const call of query.mock.calls) {
      const result = await call.result;
      assert.deepEqual(result?.fields.map(field => field.name), ["title"]);
    }
  } finally {
    query.mock.restore();
    await db.exec("ROLLBACK");
  }

  for (const visibility of ["friends", "private"]) {
    await db.query("UPDATE moviemo.film_lists SET visibility = $1", [visibility]);
    await db.query("UPDATE moviemo.tier_lists SET visibility = $1", [visibility]);
    await assertHidden();
  }
  await db.exec(`
    UPDATE moviemo.film_lists SET visibility = 'public';
    UPDATE moviemo.tier_lists SET visibility = 'public';
  `);
  await db.query(
    `INSERT INTO moviemo.contribution_restrictions(case_id, user_id, expires_at)
     VALUES (gen_random_uuid(), $1, now() + interval '1 day')`,
    [ownerId],
  );
  await assertHidden();
  await db.exec("UPDATE moviemo.contribution_restrictions SET expires_at = now() - interval '1 day'");
  assert.equal(await readTitle("lists", listId), "다시 볼 영화");
  assert.equal(await readTitle("tier-lists", listId), "올해의 영화");

  await db.query("INSERT INTO moviemo.pending_account_cleanups(user_id) VALUES ($1)", [ownerId]);
  await assertHidden();
  await db.exec(`
    DELETE FROM moviemo.pending_account_cleanups;
    UPDATE moviemo.film_lists SET title = 'https://ad.test https://ad.test https://ad.test';
    UPDATE moviemo.tier_lists SET title = 'https://ad.test https://ad.test https://ad.test';
  `);
  await assertHidden();
  await db.exec(`
    UPDATE moviemo.film_lists SET title = '새 목록';
    UPDATE moviemo.tier_lists SET title = '새 티어표';
  `);
  assert.equal(await readTitle("lists", listId), "새 목록");
  assert.equal(await readTitle("tier-lists", listId), "새 티어표");
  await db.exec("DELETE FROM moviemo.film_lists");
  assert.equal(await readTitle("lists", listId), null);
  assert.equal(await readTitle("tier-lists", listId), "새 티어표");
  await db.exec("DELETE FROM moviemo.profiles");
  await assertHidden();
});
