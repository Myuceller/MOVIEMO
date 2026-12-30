import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { GET, POST } from "../src/app/api/reports/route";
import { GET as publicFeed } from "../src/app/api/public/social/route";
import { PATCH as changeProfile } from "../src/app/api/social/route";
import { buildProfileChanges } from "../src/lib/profile-settings";
import { authenticate, verifySession } from "../src/server/auth/authenticate";
import type { DatabasePool } from "../src/server/db/pool";
import { runModerationCommand } from "../src/server/moderation/operator";
import { createCleanupDatabase } from "./cleanup-database";

function mockApi(t: TestContext, pool: DatabasePool) {
  const globals = globalThis as typeof globalThis & { moviemoPool?: unknown };
  const previousPool = globals.moviemoPool;
  globals.moviemoPool = pool;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.example.test";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  t.after(() => {
    globals.moviemoPool = previousPool;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalKey;
  });
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    assert.equal(url, "https://auth.example.test/auth/v1/user");
    const id = new Headers(options?.headers).get("authorization")?.slice("Bearer ".length);
    return Response.json({ id, is_anonymous: id === "guest", created_at: "2026-01-01T00:00:00Z" });
  });
}

function request(user: string, method = "GET", data?: unknown) {
  const headers = new Headers({ "content-type": "application/json" });
  if (user) headers.set("authorization", "Bearer " + user);
  return new Request("https://moviemo.example/api/reports", { method, headers, body: JSON.stringify(data) });
}

const profile = { targetType: "profile", targetUserId: "author", reason: "privacy", details: "개인정보 노출" };
const review = { ...profile, targetType: "review", targetId: "log-1" };
const post = { ...profile, targetType: "group_post", targetId: "12345678-1234-4123-8123-123456789abc" };
const report = (body: unknown, actor = "reporter") => POST(request(actor, "POST", body));

test("다른 탭에서 바뀐 공개 범위와 닉네임은 프로필 일부만 저장해도 유지된다", async t => {
  const { db, pool } = await createCleanupDatabase(t);
  mockApi(t, pool);
  const patchProfile = (changes: unknown) => changeProfile(request("viewer", "PATCH", changes));
  async function readSettings() {
    const { rows } = await db.query(
      `SELECT display_name, collection_visibility, collection_public
         FROM moviemo.profiles WHERE user_id = $1`,
      ["viewer"],
    );
    return rows[0];
  }
  const original = { displayName: "이전 이름", collectionVisibility: "public" } as const;
  assert.equal((await patchProfile(original)).status, 200);
  assert.equal(buildProfileChanges(original, { ...original, displayName: " 이전 이름 " }), null);

  // 친구 탭에서 비공개로 바꾼 후, 이전에 열어 둔 설정에서 닉네임만 저장한다.
  assert.equal((await patchProfile({ collectionVisibility: "private" })).status, 200);
  const rename = buildProfileChanges(original, { ...original, displayName: " 새 이름 " });
  assert.deepEqual(rename, { displayName: "새 이름" });
  const renamed = await patchProfile(rename);
  assert.equal(renamed.status, 200);
  assert.equal((await renamed.json()).collectionVisibility, "private");
  assert.deepEqual(await readSettings(), {
    display_name: "새 이름", collection_visibility: "private", collection_public: false,
  });

  // 이전 닉네임을 가진 설정 탭에서 공개 범위만 변경해도 새 닉네임이 유지된다.
  const share = buildProfileChanges(original, { ...original, collectionVisibility: "friends" });
  assert.deepEqual(share, { collectionVisibility: "friends" });
  const shared = await patchProfile(share);
  assert.equal(shared.status, 200);
  assert.equal((await shared.json()).displayName, "새 이름");
  const both = { displayName: "공개 이름", collectionVisibility: "public" } as const;
  const changes = buildProfileChanges({ ...original, collectionVisibility: "private" }, both);
  assert.deepEqual(changes, both);
  assert.equal((await patchProfile(changes)).status, 200);

  for (const invalid of [
    {}, { displayName: " " }, { collectionVisibility: null }, { displayName: "다른 이름", id: "other" },
  ]) {
    assert.equal((await patchProfile(invalid)).status, 400);
  }
  assert.deepEqual(await readSettings(), {
    display_name: "공개 이름", collection_visibility: "public", collection_public: true,
  });
});

test("신고 접수와 제재를 가짜 인증 서버와 격리된 DB로 검증한다", async t => {
  const { db, pool } = await createCleanupDatabase(t);
  mockApi(t, pool);
  const moderate = (...args: string[]) => runModerationCommand(pool, "op_01", args);

  await db.exec(`
    INSERT INTO moviemo.profiles (user_id, display_name)
      VALUES ('reporter', '신고회원'), ('other', '다른회원'), ('author', '작성회원');
    INSERT INTO moviemo.archive_owners(user_id) VALUES ('author');
    INSERT INTO moviemo.archive_movies(user_id, movie_id, position, metadata)
      VALUES ('author', 'film', 0, '{"id":"film"}');
    INSERT INTO moviemo.viewing_logs(user_id, id, movie_id, position, review, spoiler, created_at)
      VALUES ('author', 'log-1', 'film', 0, '영화 감상', false, now());
    INSERT INTO moviemo.friend_groups (id, name, owner_id) VALUES (gen_random_uuid(), '모임', 'author');
    INSERT INTO moviemo.group_members (group_id, user_id, status, invited_by)
      SELECT id, 'reporter', 'invited', 'author' FROM moviemo.friend_groups;
    INSERT INTO moviemo.group_shares (id, group_id, author_id, movie, note)
      SELECT '${post.targetId}', id, 'author', '{"id":"film"}', '추천' FROM moviemo.friend_groups;
  `);

  await t.test("회원 인증과 엄격한 입력 검증을 거치고 허위 대상에는 같은 오류를 준다", async () => {
    assert.equal((await GET(request(""))).status, 401);
    assert.equal((await report(profile, "guest")).status, 201);
    assert.equal((await report(profile, "guest")).status, 200);
    await db.exec("DELETE FROM moviemo.member_reports WHERE reporter_id = 'guest'");
    assert.equal((await report(profile, "author")).status, 400);
    for (const invalid of [
      { ...profile, reporterId: "other" }, { ...profile, targetId: "fake" }, { ...profile, reason: "fake" },
      { ...profile, details: "가".repeat(501) }, { ...review, targetId: "" }, { ...post, targetId: "not-uuid" },
    ]) assert.equal((await report(invalid)).status, 400);
    assert.equal((await report({ ...profile, details: "가".repeat(2000) })).status, 413);
    for (const hidden of [review, post, { ...profile, targetUserId: "unknown" }, { ...post, targetUserId: "other" }]) {
      const response = await report(hidden);
      assert.equal(response.status, 404);
      assert.equal((await response.json()).error.code, "REPORT_TARGET_NOT_FOUND");
    }
    await db.exec("INSERT INTO moviemo.member_blocks (blocker_id, blocked_id) VALUES ('author', 'other')");
    assert.equal((await report(profile, "other")).status, 404);
  });

  await t.test("실제 친구의 리뷰와 참여 중인 그룹의 글만 접수하고, 본인 내역에 원문을 노출하지 않는다", async () => {
    await db.exec(`
      UPDATE moviemo.profiles SET collection_visibility = 'friends' WHERE user_id = 'author';
      INSERT INTO moviemo.friendships(requester_id, recipient_id, status) VALUES ('reporter', 'author', 'accepted');
      UPDATE moviemo.group_members SET status = 'member';
    `);
    assert.equal((await report({ ...review, targetUserId: "other" })).status, 404);
    await db.exec("UPDATE moviemo.profiles SET share_reviews = false WHERE user_id = 'author'");
    assert.equal((await report(review)).status, 404);
    await db.exec("UPDATE moviemo.profiles SET share_reviews = true WHERE user_id = 'author'");
    const created = await report(review);
    assert.equal(created.status, 201);
    const { id } = await created.json();
    const duplicate = await report({ ...review, reason: "spam" });
    assert.equal(duplicate.status, 200);
    assert.deepEqual(await duplicate.json(), { id });
    const own = await GET(request("reporter"));
    assert.match(own.headers.get("cache-control") ?? "", /no-store/);
    const { reports } = await own.json();
    assert.deepEqual(reports, [{ id, targetType: "review", reason: "privacy", status: "pending", createdAt: reports[0].createdAt, decidedAt: null }]);
    assert.deepEqual(await (await GET(request("author"))).json(), { reports: [] });
    assert.deepEqual(await (await GET(request("other"))).json(), { reports: [] });

    await assert.rejects(runModerationCommand(pool, undefined, ["pending"]));
    await assert.rejects(moderate("dismiss", id));
    assert.match(JSON.stringify(await moderate("inspect", id)), /영화 감상/);
    await db.exec("UPDATE moviemo.profiles SET share_reviews = false WHERE user_id = 'author'");
    assert.doesNotMatch(JSON.stringify(await moderate("inspect", id)), /영화 감상/);
    await db.exec("UPDATE moviemo.profiles SET share_reviews = true WHERE user_id = 'author'");
    await moderate("dismiss", id, "--apply");
    await assert.rejects(moderate("restrict", id, "--apply"));
    const closed = await db.query("SELECT status, details FROM moviemo.member_reports WHERE id = $1", [id]);
    assert.deepEqual(closed.rows[0], { status: "dismissed", details: "" });

    const groupReport = await report(post);
    assert.equal(groupReport.status, 201);
    const { id: groupCaseId } = await groupReport.json();
    assert.match(JSON.stringify(await moderate("inspect", groupCaseId)), /추천/);
    await moderate("resolve", groupCaseId, "--apply");
    assert.deepEqual(await moderate("pending"), []);
  });

  await t.test("제재는 작성과 외부 열람을 제한하고 본인 조회와 탈퇴 인증을 유지하며 해제할 수 있다", async () => {
    await db.exec("UPDATE moviemo.profiles SET collection_visibility = 'public' WHERE user_id = 'author'");
    const profileUrl = "https://moviemo.example/api/public/social?profile=author";
    const readAuthor = () => publicFeed(new Request(profileUrl));
    assert.equal((await readAuthor()).status, 200);
    const { id } = await (await report(profile)).json();
    await moderate("restrict", id, "--apply");
    assert.equal((await readAuthor()).status, 404);
    const guestFeed = await publicFeed(new Request("https://moviemo.example/api/public/social"));
    assert.deepEqual((await guestFeed.json()).records, []);
    const write = request("author", "PATCH", {});
    const rejected = await changeProfile(write);
    assert.equal(rejected.status, 403);
    assert.equal((await rejected.json()).error.code, "ACCOUNT_RESTRICTED");
    assert.equal((await authenticate(request("author"))).id, "author");
    assert.equal((await verifySession(request("author", "DELETE"))).id, "author");
    assert.equal((await GET(request("author"))).status, 200);
    const visibility = await db.query(`SELECT moviemo.members_blocked(NULL, 'author') AS guest,
      moviemo.members_blocked('reporter', 'author') AS member, moviemo.members_blocked('author', 'author') AS self`);
    assert.deepEqual(visibility.rows[0], { guest: true, member: true, self: false });
    await moderate("restore", id, "--apply");
    assert.equal((await authenticate(write)).id, "author");
    assert.equal((await readAuthor()).status, 200);
    const audit = await db.query("SELECT action, operator_id FROM moviemo.moderation_actions WHERE case_id = $1 ORDER BY created_at", [id]);
    assert.deepEqual(audit.rows, [{ action: "restrict", operator_id: "op_01" }, { action: "restore", operator_id: "op_01" }]);
  });

  await t.test("한 시간 내 새 신고만 10건으로 제한하고 만료 자료와 탈퇴 회원을 정리한다", async () => {
    await db.exec(`INSERT INTO moviemo.profiles (user_id, display_name)
      SELECT 'target' || i, '대상' || i FROM generate_series(1, 8) AS i`);
    for (let index = 1; index <= 7; index++) {
      assert.equal((await report({ ...profile, targetUserId: "target" + index })).status, 201);
    }
    assert.equal((await report({ ...profile, targetUserId: "target1" })).status, 200);
    assert.equal((await report({ ...profile, targetUserId: "target8" })).status, 429);

    await db.exec(`
      UPDATE moviemo.member_reports SET decided_at = now() - interval '91 days' WHERE status <> 'pending';
      UPDATE moviemo.moderation_actions SET created_at = now() - interval '91 days';
    `);
    await moderate("purge", "--apply");
    assert.deepEqual((await db.query("SELECT action FROM moviemo.moderation_actions")).rows, [{ action: "purge" }]);
    const active = await db.query<{ id: string }>("SELECT id FROM moviemo.member_reports WHERE target_user_id = 'target1'");
    await moderate("restrict", active.rows[0].id, "--apply");
    await db.exec("DELETE FROM moviemo.profiles WHERE user_id = 'reporter'");
    assert.deepEqual((await db.query("SELECT id FROM moviemo.member_reports")).rows, []);
    await assert.rejects(authenticate(request("target1", "POST")), { code: "ACCOUNT_RESTRICTED" });
    await db.exec("UPDATE moviemo.contribution_restrictions SET expires_at = now() - interval '1 minute'");
    assert.equal((await authenticate(request("target1", "POST"))).id, "target1");
    await db.exec("DELETE FROM moviemo.profiles WHERE user_id = 'target1'");
    assert.deepEqual((await db.query("SELECT user_id FROM moviemo.contribution_restrictions")).rows, []);
  });
});
