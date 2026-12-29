import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { DELETE, GET, POST } from "../src/app/api/blocks/route";
import { GET as readPublicFeed } from "../src/app/api/public/social/route";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import type { DatabasePool } from "../src/server/db/pool";
import { createListRepository } from "../src/server/film-lists/repository";
import { createGroupRepository } from "../src/server/groups/repository";
import { listSocial, readSocialProfile, readSocialSummary, saveFriendship } from "../src/server/social/repository";
import { getSupabaseAuth } from "../src/server/supabase/auth";
import { createTierListRepository } from "../src/server/tier-lists/repository";
import type { PublicSocial } from "../src/types/public-social";
import { createCleanupDatabase } from "./cleanup-database";

async function setupBlockApi(context: TestContext) {
  const { db, pool } = await createCleanupDatabase(context);
  const globals = globalThis as typeof globalThis & { moviemoPool?: DatabasePool };
  const previousPool = globals.moviemoPool;
  const previousEnv = process.env;
  globals.moviemoPool = pool;
  process.env = {
    ...previousEnv,
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  context.after(() => {
    globals.moviemoPool = previousPool;
    process.env = previousEnv;
  });
  context.mock.method(getSupabaseAuth(), "getUser", async (userId: string) => ({
    data: { user: { id: userId, created_at: "2025-01-01T00:00:00Z", is_anonymous: userId === "guest" } },
    error: null,
  }));
  await db.exec(`
    INSERT INTO moviemo.profiles (user_id, display_name, collection_visibility) VALUES
      ('alice', '관객 하나', 'public'), ('bob', '관객 둘', 'public'), ('kim', '관객 셋', 'public');
    INSERT INTO moviemo.friendships (requester_id, recipient_id, status)
      VALUES ('bob', 'alice', 'accepted'), ('alice', 'kim', 'accepted');
  `);
  return { db, groups: createGroupRepository(), lists: createListRepository(), tiers: createTierListRepository() };
}

function requestBlocks(method: "POST" | "DELETE" | "GET", actorId?: string, body?: string) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (actorId) headers.set("Authorization", "Bearer " + actorId);
  const request = new Request("http://localhost/api/blocks", { method, headers, body });
  return { GET, POST, DELETE }[method](request);
}

async function changeBlock(method: "POST" | "DELETE", actorId: string, userId: string) {
  const response = await requestBlocks(method, actorId, JSON.stringify({ userId }));
  assert.equal(response.status, 204);
  assert.equal(await response.text(), "");
}

test("차단 API는 로그인한 본인의 목록만 반환하고 자기 자신이나 잘못된 요청을 거부한다", async (context) => {
  const { db } = await setupBlockApi(context);
  for (const method of ["GET", "POST", "DELETE"] as const) {
    assert.equal((await requestBlocks(method)).status, 401);
  }
  await changeBlock("POST", "guest", "bob");
  assert.deepEqual((await (await requestBlocks("GET", "guest")).json()).blocks, [{ userId: "bob", displayName: "관객 둘" }]);
  await changeBlock("DELETE", "guest", "bob");
  for (const body of ["{", "{}", '{"userId":"alice"}', '{"userId":"?"}', '{"userId":"bob","blockerId":"kim"}']) {
    assert.equal((await requestBlocks("POST", "alice", body)).status, 400);
  }
  assert.equal((await requestBlocks("POST", "alice", '{"userId":"missing"}')).status, 404);
  assert.equal((await requestBlocks("POST", "alice", " ".repeat(1025))).status, 413);
  const invalidFormat = new Request("http://localhost/api/blocks", {
    method: "POST", body: '{"userId":"bob"}',
    headers: { Authorization: "Bearer alice", "Content-Type": "application/json-patch+json" },
  });
  assert.equal((await POST(invalidFormat)).status, 415);
  await changeBlock("POST", "alice", "bob");
  await changeBlock("POST", "alice", "bob");
  const response = await requestBlocks("GET", "alice");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { blocks: [{ userId: "bob", displayName: "관객 둘" }] });
  assert.deepEqual(await (await requestBlocks("GET", "bob")).json(), { blocks: [] });
  await changeBlock("POST", "bob", "alice");
  await db.exec("DELETE FROM moviemo.profiles WHERE user_id = 'bob'");
  assert.deepEqual((await db.query("SELECT * FROM moviemo.member_blocks")).rows, []);
});

test("차단은 양쪽 친구 요청과 그룹 초대를 정리하고 해제해도 이전 관계를 복구하지 않는다", async (context) => {
  const { db, groups } = await setupBlockApi(context);
  const invitation = await groups.applyAction("alice", { action: "create", name: "영화 모임", invitees: ["bob", "kim"] });
  assert.ok("id" in invitation && invitation.id);
  await groups.applyAction("bob", { action: "create", name: "산책 모임", invitees: ["alice"] });
  await changeBlock("POST", "alice", "bob");
  assert.deepEqual((await groups.overview("alice")).invitations, []);
  assert.deepEqual((await groups.overview("bob")).invitations, []);
  assert.equal((await readSocialSummary("kim")).incomingGroupInvitations, 1);
  await assert.rejects(groups.applyAction("bob", { action: "accept", groupId: invitation.id }), { code: "GROUP_NOT_FOUND" });
  await assert.rejects(groups.applyAction("alice", { action: "invite", groupId: invitation.id, invitees: ["bob"] }), { code: "NOT_FRIEND" });
  await assert.rejects(saveFriendship("alice", "bob", "request"), { code: "PROFILE_NOT_FOUND" });
  await assert.rejects(saveFriendship("bob", "alice", "request"), { code: "PROFILE_NOT_FOUND" });
  await changeBlock("POST", "bob", "alice");
  await changeBlock("DELETE", "alice", "bob");
  await assert.rejects(readSocialProfile("alice", "bob"), { code: "PROFILE_NOT_FOUND" });
  await changeBlock("DELETE", "bob", "alice");
  assert.equal((await readSocialProfile("alice", "bob")).profile.friendship, "none");
  assert.equal((await readSocialSummary("bob")).incomingGroupInvitations, 0);
  await saveFriendship("bob", "alice", "request");
  assert.equal((await readSocialSummary("alice")).incomingRequests, 1);
  await changeBlock("POST", "alice", "bob");
  assert.equal((await readSocialSummary("alice")).incomingRequests, 0);
  assert.deepEqual((await db.query("SELECT * FROM moviemo.friendships WHERE requester_id = 'bob'")).rows, []);
});

test("초대 취소가 실패하면 차단과 친구 삭제를 함께 되돌린다", async (context) => {
  const { db, groups } = await setupBlockApi(context);
  await groups.applyAction("alice", { action: "create", name: "영화 모임", invitees: ["bob"] });
  await db.exec(`
    CREATE TABLE keep_invitation (group_id uuid, user_id text,
      FOREIGN KEY (group_id, user_id) REFERENCES moviemo.group_members);
    INSERT INTO keep_invitation SELECT group_id, user_id FROM moviemo.group_members WHERE status = 'invited';
  `);
  assert.equal((await requestBlocks("POST", "alice", '{"userId":"bob"}')).status, 500);
  assert.deepEqual(await (await requestBlocks("GET", "alice")).json(), { blocks: [] });
  assert.equal((await readSocialProfile("alice", "bob")).profile.friendship, "friends");
  assert.equal((await readSocialSummary("bob")).incomingGroupInvitations, 1);
});

test("공개 피드와 검색도 로그인한 두 사람에게만 상대의 프로필과 감상을 숨긴다", async (context) => {
  const { db } = await setupBlockApi(context);
  await db.exec(`
    INSERT INTO moviemo.archive_owners (user_id) SELECT user_id FROM moviemo.profiles;
    INSERT INTO moviemo.archive_movies (user_id, movie_id, position, metadata)
      SELECT user_id, '1', 0, '{"id":"1","title":"영화"}'::jsonb FROM moviemo.profiles;
    INSERT INTO moviemo.viewing_logs (user_id, id, movie_id, position, review, spoiler, created_at)
      SELECT user_id, 'log', '1', 0, '감상', false, now() FROM moviemo.profiles;
  `);
  function publicFeed(viewerId?: string, query = "") {
    return readPublicFeed(new Request("http://localhost/api/public/social?" + query, {
      headers: viewerId ? { Authorization: "Bearer " + viewerId } : {},
    }));
  }
  assert.equal((await publicFeed("alice", "profile=bob")).status, 200);
  await changeBlock("POST", "alice", "bob");
  for (const [viewerId, authorId] of [["alice", "bob"], ["bob", "alice"]]) {
    assert.deepEqual((await listSocial(viewerId, "discover", "관객", 1)).users.map(user => user.id), ["kim"]);
    await assert.rejects(readSocialProfile(viewerId, authorId), { code: "PROFILE_NOT_FOUND" });
    assert.equal((await publicFeed(viewerId, "profile=" + authorId)).status, 404);
    const feed: PublicSocial = await (await publicFeed(viewerId)).json();
    assert.deepEqual(feed.records.map(record => record.userId).sort(), [viewerId, "kim"]);
    const search: PublicSocial = await (await publicFeed(viewerId, "q=관객")).json();
    assert.deepEqual(search.profiles.map(profile => profile.id).sort(), [viewerId, "kim"]);
  }
  for (const viewerId of [undefined, "kim"]) {
    const feed: PublicSocial = await (await publicFeed(viewerId)).json();
    assert.equal(feed.records.length, 3);
    assert.equal((await publicFeed(viewerId, "profile=bob")).status, 200);
  }
});

test("같은 그룹의 기존 기록은 보존하고 새 태그와 상대의 공유글·리스트·투표 접근은 막는다", async (context) => {
  const { groups, lists, tiers } = await setupBlockApi(context);
  const group = await groups.applyAction("alice", { action: "create", name: "시사회", invitees: ["bob", "kim"] });
  assert.ok("id" in group && group.id);
  const groupId = group.id;
  for (const userId of ["bob", "kim"]) await groups.applyAction(userId, { action: "accept", groupId });
  const list = await lists.create("bob", { title: "공개", description: "", visibility: "public", items: [] });
  const tier = await tiers.create("bob", { title: "티어", visibility: "public", ranks: [{ id: "s", name: "최고" }], items: [] });
  await groups.applyAction("bob", { action: "list", groupId, listId: list.id, note: "추천" });
  const poll = await groups.applyAction("bob", {
    action: "createPoll", groupId, title: "다음 영화", closesAt: null, allowsMultiple: true,
  });
  assert.ok("id" in poll && poll.id);
  await changeBlock("POST", "alice", "bob");
  const detail = await groups.detail("alice", groupId);
  assert.equal(detail.members.length, 3);
  assert.deepEqual(detail.shares, []);
  assert.deepEqual(detail.polls, []);
  const movie = normalizeMovie(movies[0]);
  await assert.rejects(groups.applyAction("alice", {
    action: "addPollCandidate", groupId, pollId: poll.id, movie,
  }), { code: "POLL_NOT_FOUND" });
  await assert.rejects(groups.applyAction("bob", {
    action: "movie", category: "watched", groupId, movie, note: "", watcherIds: ["alice"],
  }), { code: "NOT_GROUP_MEMBER" });
  await assert.rejects(groups.sharedList("alice", groupId, list.id), { code: "GROUP_NOT_FOUND" });
  await assert.rejects(lists.read(list.id, "alice"), { code: "LIST_NOT_FOUND" });
  await assert.rejects(tiers.read(tier.id, "alice"), { code: "LIST_NOT_FOUND" });
  assert.equal((await lists.read(list.id, null)).id, list.id);
  assert.equal((await tiers.read(tier.id, null)).id, tier.id);
  assert.equal((await groups.detail("kim", groupId)).shares.length, 1);
  assert.equal((await groups.detail("kim", groupId)).polls.length, 1);
  await changeBlock("DELETE", "alice", "bob");
  assert.equal((await groups.detail("alice", groupId)).shares.length, 1);
});
