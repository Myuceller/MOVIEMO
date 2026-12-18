import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { createArchiveMerger } from "../src/server/archive/merge-repository";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";

const guestId = "10000000-0000-4000-8000-000000000001";
const memberId = "10000000-0000-4000-8000-000000000002";
const deletedId = "10000000-0000-4000-8000-000000000003";
const missingId = "10000000-0000-4000-8000-000000000004";

async function createDatabase(t: TestContext, auth: "supabase" | "legacy" | "none" = "supabase") {
  const db = new PGlite();
  t.after(() => db.close());
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) {
            return db.query<T>(sql, values);
          }
          const statements = await db.exec(sql);
          return { rows: (statements.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  if (auth !== "none") {
    await db.exec(`
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, deleted_at timestamptz);
    `);
  }
  if (auth === "supabase") {
    await db.exec("ALTER TABLE auth.users ADD COLUMN is_anonymous boolean NOT NULL DEFAULT false");
    await db.query(
      `INSERT INTO auth.users (id, is_anonymous, deleted_at)
       VALUES ($1, true, NULL), ($2, false, NULL), ($3, true, now())`,
      [guestId, memberId, deletedId],
    );
  }
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  return { db, merge: createArchiveMerger(() => pool) };
}

function ensureProfile(db: PGlite, userId: string) {
  return db.query(
    `INSERT INTO scenelog.profiles (user_id, display_name) VALUES ($1, '영화친구')
     ON CONFLICT (user_id) DO NOTHING RETURNING user_id`,
    [userId],
  );
}

test("익명 계정은 개인 기록만 시작할 수 있고 연동 후 같은 ID로 프로필을 만든다", async t => {
  const { db } = await createDatabase(t);
  await db.query("INSERT INTO scenelog.archive_owners (user_id) VALUES ($1)", [guestId]);
  await assert.rejects(ensureProfile(db, guestId), { code: "42501" });
  assert.deepEqual((await db.query("SELECT user_id FROM scenelog.profiles")).rows, []);
  assert.deepEqual((await db.query("SELECT user_id FROM scenelog.user_achievements")).rows, []);
  assert.deepEqual((await ensureProfile(db, memberId)).rows, [{ user_id: memberId }]);

  await db.query("UPDATE auth.users SET is_anonymous = false WHERE id = $1", [guestId]);
  assert.deepEqual((await ensureProfile(db, guestId)).rows, [{ user_id: guestId }]);
  const owners = await db.query("SELECT user_id FROM scenelog.archive_owners");
  assert.deepEqual(owners.rows, [{ user_id: guestId }]);

  // 기존 회원의 중복 생성 요청은 Auth 테이블을 읽을 수 없어도 성공한다.
  await db.exec("ALTER TABLE auth.users RENAME TO unavailable_users");
  assert.deepEqual((await ensureProfile(db, memberId)).rows, []);
});

test("없는 계정과 탈퇴한 게스트에는 기존의 비활성 계정 검사가 먼저 적용된다", async t => {
  const { db } = await createDatabase(t);
  for (const userId of [missingId, deletedId]) {
    await assert.rejects(ensureProfile(db, userId), { code: "23503" });
    await assert.rejects(
      db.query("INSERT INTO scenelog.archive_owners (user_id) VALUES ($1)", [userId]),
      { code: "23503" },
    );
  }
});

test("이전 후 구버전의 지연 저장은 전부 롤백하고 회원 저장과 연쇄 삭제는 허용한다", async t => {
  const { db, merge } = await createDatabase(t);
  const transfer = { anonymousUserId: guestId, accountUserId: memberId };
  await merge(transfer);
  await merge(transfer);

  await assert.rejects(db.transaction(async transaction => {
    await transaction.query(
      `INSERT INTO scenelog.archive_movies (user_id, movie_id, position, metadata)
       VALUES ($1, '42', 0, '{"id":"42"}')`,
      [guestId],
    );
    await transaction.query(
      "UPDATE scenelog.archive_owners SET revision = revision + 1 WHERE user_id = $1",
      [guestId],
    );
  }), { code: "55000" });
  assert.deepEqual((await db.query("SELECT user_id FROM scenelog.archive_movies")).rows, []);
  const guest = await db.query(
    `SELECT merged_into_user_id, revision::integer AS revision
     FROM scenelog.archive_owners WHERE user_id = $1`,
    [guestId],
  );
  assert.deepEqual(guest.rows, [{ merged_into_user_id: memberId, revision: 1 }]);
  const updated = await db.query(
    "UPDATE scenelog.archive_owners SET revision = revision + 1 WHERE user_id = $1 RETURNING user_id",
    [memberId],
  );
  assert.deepEqual(updated.rows, [{ user_id: memberId }]);
  await db.query("DELETE FROM scenelog.archive_owners WHERE user_id = $1", [memberId]);
  assert.deepEqual((await db.query("SELECT user_id FROM scenelog.archive_owners")).rows, []);
});

test("익명 여부 열이 없는 Auth 환경에서는 탈퇴 검사만 유지한다", async t => {
  const { db } = await createDatabase(t, "legacy");
  await db.query("INSERT INTO auth.users (id) VALUES ($1)", [memberId]);
  assert.deepEqual((await ensureProfile(db, memberId)).rows, [{ user_id: memberId }]);
  await assert.rejects(ensureProfile(db, missingId), { code: "23503" });
});

test("Auth가 없는 개발 DB는 자체 사용자 ID로 프로필을 생성할 수 있다", async t => {
  const { db } = await createDatabase(t, "none");
  assert.deepEqual((await ensureProfile(db, "local-user")).rows, [{ user_id: "local-user" }]);
});
