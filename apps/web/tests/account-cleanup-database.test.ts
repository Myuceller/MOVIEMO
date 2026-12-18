import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { deleteAccountData, previewAccountDataCleanup } from "../src/server/account-cleanup/database";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createListRepository } from "../src/server/film-lists/repository";
import { ApiError } from "../src/server/http/errors";
import { createPublicReader } from "../src/server/social/public-repository";

const departedId = "80000000-0000-4000-8000-000000000001";
const successorId = "80000000-0000-4000-8000-000000000002";
const secondMemberId = "80000000-0000-4000-8000-000000000003";
const inviteeId = "80000000-0000-4000-8000-000000000004";
const deletedMemberId = "80000000-0000-4000-8000-000000000005";
const transferredGroupId = "90000000-0000-4000-8000-000000000001";
const closedGroupId = "90000000-0000-4000-8000-000000000002";
const otherGroupId = "90000000-0000-4000-8000-000000000003";
const publicListId = "a0000000-0000-4000-8000-000000000001";

async function createCleanupDatabase(t: TestContext) {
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
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  await db.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, deleted_at timestamptz)");
  return { pool, db };
}

test("탈퇴 계정은 공개 링크와 사진을 정리하고 다른 회원의 그룹·개인 기록은 보존한다", async (t) => {
  const { pool, db } = await createCleanupDatabase(t);
  const publicReader = createPublicReader(() => pool);
  const lists = createListRepository(() => pool);
  const readDepartedProfile = () => publicReader({ profile: departedId, q: "", page: 1 });
  const readPublicList = () => lists.read(publicListId, null);
  const userIds = [departedId, successorId, secondMemberId, inviteeId, deletedMemberId];
  await db.query(`INSERT INTO scenelog.profiles (user_id, display_name, collection_visibility)
    SELECT user_id, '공개 프로필', 'public' FROM unnest($1::text[]) AS user_id`, [userIds]);
  await db.query(`INSERT INTO auth.users(id, deleted_at)
    SELECT user_id, CASE WHEN user_id = $2::uuid THEN now() END
    FROM unnest($1::uuid[]) AS user_id`, [userIds.slice(1), deletedMemberId]);
  await db.query("INSERT INTO scenelog.archive_owners(user_id) VALUES ($1),($2)", [departedId, successorId]);
  await db.exec(`INSERT INTO scenelog.archive_movies (user_id, movie_id, position, metadata)
    SELECT user_id,'1',0,'{"id":"1"}'::jsonb FROM scenelog.archive_owners;
    INSERT INTO scenelog.viewing_logs(user_id, id, movie_id, position, review, spoiler, created_at)
    SELECT user_id,'log','1',0,'공개 감상',false,now() FROM scenelog.archive_owners;
    INSERT INTO scenelog.watchlist(user_id, movie_id, position)
    SELECT user_id,'1',0 FROM scenelog.archive_owners;`);
  await db.query("INSERT INTO scenelog.film_lists(id, owner_id, title, visibility) VALUES($1,$2,'내 영화','public')", [publicListId, departedId]);
  await db.query(`INSERT INTO scenelog.tier_lists(id, owner_id, title, ranks, is_default)
    VALUES (gen_random_uuid(), $1, '내 기본 티어', '[]', true),
           (gen_random_uuid(), $1, '내 주제 티어', '[]', false),
           (gen_random_uuid(), $2, '남길 기본 티어', '[]', true),
           (gen_random_uuid(), $2, '남길 주제 티어', '[]', false)`, [departedId, successorId]);
  await db.query("INSERT INTO scenelog.friendships(requester_id, recipient_id, status) VALUES ($1,$2,'accepted')", [successorId, departedId]);
  await db.query("INSERT INTO scenelog.follows(follower_id, following_id) VALUES ($1,$2)", [departedId, successorId]);
  await db.query(`INSERT INTO scenelog.friend_groups(id,name,owner_id,default_photo)
    VALUES ($1,'인계',$4,'old'),($2,'폐쇄',$4,'old'),($3,'타인 소유',$5,'keep')`,
    [transferredGroupId, closedGroupId, otherGroupId, departedId, secondMemberId]);
  await db.query(`INSERT INTO scenelog.group_members(group_id,user_id,status,invited_by,created_at,personal_photo)
    VALUES ($1,$4,'member',$4,'2020-01-01','old'),($1,$8,'member',$4,'2020-01-02',NULL),
           ($1,$6,'member',$4,'2020-03-01',NULL),($1,$5,'member',$4,'2020-03-01','keep'),
           ($1,$7,'invited',$4,'2020-01-03',NULL),($2,$4,'member',$4,'2020-01-01',NULL),
           ($2,$7,'invited',$4,'2020-01-02',NULL),($3,$6,'member',$6,'2020-01-01',NULL),
           ($3,$4,'member',$6,'2020-01-02','old')`,
    [transferredGroupId, closedGroupId, otherGroupId, departedId, successorId, secondMemberId, inviteeId, deletedMemberId]);
  await db.query(`INSERT INTO scenelog.group_shares(id,group_id,author_id,movie,note)
    VALUES (gen_random_uuid(),$1,$2,'{"id":"1"}','남길 추천'),(gen_random_uuid(),$1,$3,'{"id":"2"}','지울 추천')`,
    [transferredGroupId, successorId, departedId]);
  await db.query(`INSERT INTO scenelog.group_movie_votes(group_id,user_id,share_id)
    SELECT group_id,author_id,id FROM scenelog.group_shares
    UNION ALL SELECT group_id,$1,id FROM scenelog.group_shares WHERE author_id = $2`,
    [secondMemberId, departedId]);

  const expectedPlan = {
    hasProfile: true, hasArchive: true, viewingLogCount: 1, filmListCount: 1, tierListCount: 2,
    ownedGroups: [{ groupId: transferredGroupId, successorId }, { groupId: closedGroupId, successorId: null }],
  };
  assert.deepEqual(await previewAccountDataCleanup(pool, departedId), expectedPlan);
  assert.equal((await readDepartedProfile()).records[0].review, "공개 감상");
  assert.equal((await readPublicList()).id, publicListId);

  // 마지막 프로필 삭제를 실패시켜 앞에서 수행한 그룹 인계와 아카이브 삭제까지 되돌아가는지 검사한다.
  await db.exec(`CREATE FUNCTION refuse_profile_delete() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'injected failure'; END $$;
    CREATE TRIGGER fail_cleanup BEFORE DELETE ON scenelog.profiles FOR EACH ROW EXECUTE FUNCTION refuse_profile_delete()`);
  await assert.rejects(deleteAccountData(pool, departedId), /injected failure/);
  assert.deepEqual(await previewAccountDataCleanup(pool, departedId), expectedPlan);
  assert.equal((await readDepartedProfile()).records.length, 1);
  await db.exec("DROP TRIGGER fail_cleanup ON scenelog.profiles");
  assert.deepEqual(await deleteAccountData(pool, departedId), expectedPlan);

  const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;
  await assert.rejects(readDepartedProfile(), isNotFound);
  await assert.rejects(readPublicList(), isNotFound);
  assert.deepEqual((await db.query("SELECT owner_id, title FROM scenelog.tier_lists ORDER BY is_default DESC")).rows, [
    { owner_id: successorId, title: "남길 기본 티어" },
    { owner_id: successorId, title: "남길 주제 티어" },
  ]);
  assert.deepEqual((await publicReader({ q: "", page: 1 })).records.map((record) => record.userId), [successorId]);
  assert.deepEqual((await db.query("SELECT user_id FROM scenelog.watchlist")).rows, [{ user_id: successorId }]);
  assert.deepEqual((await db.query("SELECT id, owner_id, convert_from(default_photo, 'UTF8') AS photo FROM scenelog.friend_groups ORDER BY id")).rows, [
    { id: transferredGroupId, owner_id: successorId, photo: null },
    { id: otherGroupId, owner_id: secondMemberId, photo: "keep" },
  ]);
  assert.deepEqual((await db.query(`SELECT user_id, convert_from(personal_photo,'UTF8') AS photo
    FROM scenelog.group_members WHERE group_id = $1 ORDER BY user_id`, [transferredGroupId])).rows, [
    { user_id: successorId, photo: "keep" }, { user_id: secondMemberId, photo: null }, { user_id: deletedMemberId, photo: null },
  ]);
  assert.deepEqual((await db.query("SELECT note FROM scenelog.group_shares")).rows, [{ note: "남길 추천" }]);
  assert.deepEqual((await db.query("SELECT user_id FROM scenelog.group_movie_votes")).rows, [{ user_id: successorId }]);
  assert.deepEqual((await db.query(`SELECT
    (SELECT count(*)::int FROM scenelog.group_members WHERE user_id = $1 OR invited_by = $1) AS memberships,
    (SELECT count(*)::int FROM scenelog.user_achievements WHERE user_id = $1) AS titles,
    (SELECT count(*)::int FROM scenelog.friendships) AS friends,
    (SELECT count(*)::int FROM scenelog.follows) AS follows`, [departedId])).rows,
    [{ memberships: 0, titles: 0, friends: 0, follows: 0 }]);
  assert.deepEqual(await deleteAccountData(pool, departedId), {
    hasProfile: false, hasArchive: false, viewingLogCount: 0, filmListCount: 0, tierListCount: 0, ownedGroups: [],
  });
});

test("대상 DB의 활성 Auth 계정은 보호하고, 소프트 삭제된 계정의 독립 아카이브도 정리한다", async (t) => {
  const { pool, db } = await createCleanupDatabase(t);
  await db.query("INSERT INTO auth.users(id) VALUES($1)", [departedId]);
  await db.query("INSERT INTO scenelog.archive_owners(user_id) VALUES($1)", [departedId]);
  await assert.rejects(previewAccountDataCleanup(pool, departedId), /활성 Auth 계정/);
  await assert.rejects(deleteAccountData(pool, departedId), /활성 Auth 계정/);
  await db.query("UPDATE auth.users SET deleted_at = now() WHERE id = $1", [departedId]);
  await db.exec(`CREATE ROLE cleanup_limited;
    GRANT USAGE ON SCHEMA scenelog, auth TO cleanup_limited;
    GRANT SELECT ON auth.users TO cleanup_limited;
    GRANT SELECT, UPDATE, DELETE ON ALL TABLES IN SCHEMA scenelog TO cleanup_limited;
    SET ROLE cleanup_limited`);
  const isRowSecurityError = (error: unknown) =>
    error instanceof Error && "code" in error && error.code === "42501";
  await assert.rejects(previewAccountDataCleanup(pool, departedId), isRowSecurityError);
  await assert.rejects(deleteAccountData(pool, departedId), isRowSecurityError);
  await db.exec("RESET ROLE");
  assert.deepEqual(await deleteAccountData(pool, departedId), {
    hasProfile: false, hasArchive: true, viewingLogCount: 0, filmListCount: 0, tierListCount: 0, ownedGroups: [],
  });
  assert.equal((await db.query("SELECT user_id FROM scenelog.archive_owners")).rows.length, 0);
});
