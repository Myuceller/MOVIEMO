import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { inTransaction } from "../src/server/db/transaction";
import { createGroupRepository } from "../src/server/groups/repository";
import { mergeGuestSocial } from "../src/server/social/merge-guest";
import { createCleanupDatabase } from "./cleanup-database";

async function prepareMerge(context: TestContext, peers: string[]) {
  const { db, pool } = await createCleanupDatabase(context);
  await db.query(
    `INSERT INTO moviemo.profiles (user_id, display_name)
     SELECT id, id FROM unnest($1::text[]) AS id`,
    [["guest", "account", ...peers]],
  );
  const groups = createGroupRepository(() => pool);

  async function mergeAndRemoveGuest() {
    await inTransaction(pool, async (client) => {
      await client.query(
        "SELECT user_id FROM moviemo.profiles WHERE user_id IN ('guest', 'account') ORDER BY user_id FOR UPDATE",
      );
      await mergeGuestSocial(client, "guest", "account");
      await client.query("DELETE FROM moviemo.profiles WHERE user_id = 'guest'");
    });
  }
  return { db, groups, mergeAndRemoveGuest };
}

test("친구는 수락을 우선하되 서로 보낸 요청만으로는 친구가 되지 않고 차단은 양방향 모두 적용된다", async (context) => {
  const { db, mergeAndRemoveGuest } = await prepareMerge(context, [
    "friend", "sent", "received", "mutual", "blocked", "blocker", "legacy",
  ]);
  await db.exec(`
    INSERT INTO moviemo.friendships (requester_id, recipient_id, status) VALUES
      ('guest', 'account', 'accepted'), ('friend', 'guest', 'accepted'),
      ('account', 'friend', 'pending'), ('guest', 'sent', 'pending'),
      ('received', 'guest', 'pending'), ('account', 'mutual', 'pending'),
      ('mutual', 'guest', 'pending'), ('guest', 'blocked', 'accepted'),
      ('blocker', 'account', 'accepted');
    INSERT INTO moviemo.member_blocks (blocker_id, blocked_id)
      VALUES ('account', 'blocked'), ('blocker', 'guest');
    INSERT INTO moviemo.follows (follower_id, following_id)
      VALUES ('guest', 'legacy'), ('legacy', 'guest'), ('guest', 'account');
  `);

  await mergeAndRemoveGuest();
  const friendships = await db.query(
    "SELECT requester_id, recipient_id, status FROM moviemo.friendships ORDER BY requester_id, recipient_id",
  );
  assert.deepEqual(friendships.rows, [
    { requester_id: "account", recipient_id: "friend", status: "accepted" },
    { requester_id: "account", recipient_id: "mutual", status: "pending" },
    { requester_id: "account", recipient_id: "sent", status: "pending" },
    { requester_id: "received", recipient_id: "account", status: "pending" },
  ]);
  const blocks = await db.query("SELECT blocker_id, blocked_id FROM moviemo.member_blocks ORDER BY blocker_id");
  assert.deepEqual(blocks.rows, [
    { blocker_id: "account", blocked_id: "blocked" },
    { blocker_id: "blocker", blocked_id: "account" },
  ]);
  const follows = await db.query("SELECT follower_id, following_id FROM moviemo.follows ORDER BY follower_id");
  assert.deepEqual(follows.rows, [
    { follower_id: "account", following_id: "legacy" },
    { follower_id: "legacy", following_id: "account" },
  ]);
});

test("기존 멤버와 방장 권한은 보존하고, 만료된 초대나 차단된 초대를 되살리지 않는다", async (context) => {
  const { db, groups, mergeAndRemoveGuest } = await prepareMerge(context, [
    "friend", "invited", "blocked", "owner",
  ]);
  await db.exec(`
    INSERT INTO moviemo.friendships (requester_id, recipient_id, status, created_at) VALUES
      ('guest', 'account', 'accepted', '2025-01-01'),
      ('guest', 'friend', 'accepted', '2025-01-01'),
      ('guest', 'invited', 'accepted', '2025-01-01'),
      ('guest', 'blocked', 'accepted', '2025-01-01'),
      ('guest', 'owner', 'accepted', '2025-03-01'),
      ('account', 'owner', 'accepted', '2025-01-01');
    INSERT INTO moviemo.member_blocks (blocker_id, blocked_id) VALUES ('blocked', 'account');
  `);
  async function createGroup(ownerId: string, name: string, invitees: string[]) {
    const group = await groups.applyAction(ownerId, { action: "create", name, invitees });
    assert.ok("id" in group && group.id);
    return group.id;
  }
  const owned = await createGroup("guest", "방장", ["account", "friend", "invited", "blocked"]);
  await groups.applyAction("account", { action: "accept", groupId: owned });
  await groups.applyAction("friend", { action: "accept", groupId: owned });
  const joined = await createGroup("owner", "가입", ["guest", "account"]);
  await groups.applyAction("guest", { action: "accept", groupId: joined });
  const photo = Buffer.from("photo");
  await groups.applyAction("guest", {
    action: "setPersonalPhoto", groupId: joined, photoBase64: photo.toString("base64"),
  }, photo);
  const invitation = await createGroup("owner", "유효", ["guest"]);
  const stale = await createGroup("owner", "만료", ["guest"]);
  await db.query(
    "UPDATE moviemo.group_members SET created_at = '2025-02-01' WHERE group_id = $1 AND user_id = 'guest'",
    [stale],
  );

  await mergeAndRemoveGuest();
  const group = await groups.detail("account", owned);
  assert.equal(group.group.ownerId, "account");
  assert.deepEqual(group.members.map(member => member.id).sort(), ["account", "friend"]);
  assert.deepEqual(group.pendingInvites.map(member => member.id), ["invited"]);
  await groups.applyAction("invited", { action: "accept", groupId: owned });
  assert.equal((await groups.detail("account", joined)).group.ownerId, "owner");
  assert.deepEqual(Buffer.from(await groups.readPhoto("account", joined)), photo);
  const overview = await groups.overview("account");
  assert.deepEqual(overview.invitations.map(invite => invite.id), [invitation]);
  await assert.rejects(groups.detail("account", invitation), { code: "GROUP_NOT_FOUND" });
  await assert.rejects(groups.applyAction("account", { action: "accept", groupId: stale }), {
    code: "GROUP_NOT_FOUND",
  });
  await groups.applyAction("account", { action: "accept", groupId: invitation });
  await db.exec("DELETE FROM moviemo.member_blocks");
  assert.deepEqual((await groups.overview("blocked")).invitations, []);
});

test("공유한 글, 관람자, 공개·익명 투표와 리스트는 원본 삭제 후에도 남고 중복 투표는 합친다", async (context) => {
  const { db, groups, mergeAndRemoveGuest } = await prepareMerge(context, ["friend"]);
  await db.exec(`
    INSERT INTO moviemo.friend_groups (id, name, owner_id) VALUES (gen_random_uuid(), '모임', 'guest');
    INSERT INTO moviemo.group_members (group_id, user_id, status, invited_by)
      SELECT id, user_id, 'member', 'guest' FROM moviemo.friend_groups CROSS JOIN moviemo.profiles;
    INSERT INTO moviemo.film_lists (id, owner_id, title, visibility) VALUES
      (gen_random_uuid(), 'guest', '공유 목록', 'friends');
    INSERT INTO moviemo.group_shares (id, group_id, author_id, list_id)
      SELECT gen_random_uuid(), g.id, 'guest', l.id FROM moviemo.friend_groups g CROSS JOIN moviemo.film_lists l;
    INSERT INTO moviemo.group_shares (id, group_id, author_id, movie, movie_category)
      SELECT gen_random_uuid(), id, 'guest', '{"id":"movie"}', 'watched' FROM moviemo.friend_groups;
    INSERT INTO moviemo.group_share_watchers (share_id, user_id)
      SELECT id, user_id FROM moviemo.group_shares CROSS JOIN moviemo.profiles WHERE movie IS NOT NULL;
    INSERT INTO moviemo.group_movie_votes (group_id, user_id, share_id)
      SELECT group_id, 'guest', id FROM moviemo.group_shares WHERE movie IS NOT NULL;
    INSERT INTO moviemo.group_polls (id, group_id, creator_id, title, allows_multiple, is_anonymous)
      SELECT gen_random_uuid(), id, 'guest', title, title <> 'single', title = 'anonymous'
      FROM moviemo.friend_groups CROSS JOIN unnest(ARRAY['single','multiple','anonymous']) AS title;
    INSERT INTO moviemo.group_poll_candidates (id, group_id, poll_id, added_by, movie)
      SELECT gen_random_uuid(), group_id, id, 'guest', jsonb_build_object('id', movie_id)
      FROM moviemo.group_polls CROSS JOIN unnest(ARRAY['one','two']) AS movie_id;
    INSERT INTO moviemo.group_poll_ballots (group_id, poll_id, candidate_id, user_id)
      SELECT c.group_id, c.poll_id, c.id, 'guest' FROM moviemo.group_poll_candidates c
      JOIN moviemo.group_polls p ON p.id = c.poll_id
      WHERE c.movie->>'id' = 'one' OR p.title = 'multiple';
    INSERT INTO moviemo.group_poll_ballots (group_id, poll_id, candidate_id, user_id)
      SELECT c.group_id, c.poll_id, c.id, 'account' FROM moviemo.group_poll_candidates c
      JOIN moviemo.group_polls p ON p.id = c.poll_id
      WHERE c.movie->>'id' = 'two' AND p.title <> 'anonymous';
  `);

  await mergeAndRemoveGuest();
  const [group] = (await groups.overview("account")).groups;
  const detail = await groups.detail("account", group.id);
  assert.equal(detail.shares.length, 2);
  assert.ok(detail.shares.every(share => share.authorId === "account"));
  const watched = detail.shares.find(share => share.movie);
  assert.deepEqual(watched?.watchers.map(watcher => watcher.id).sort(), ["account", "friend"]);
  const listId = detail.shares.find(share => share.listId)?.listId;
  assert.ok(listId);
  assert.equal((await groups.sharedList("friend", group.id, listId)).ownerId, "account");
  const votes = await db.query("SELECT user_id FROM moviemo.group_movie_votes");
  assert.deepEqual(votes.rows, [{ user_id: "account" }]);
  assert.equal(detail.polls.length, 3);
  for (const poll of detail.polls) {
    assert.ok(poll.canManage);
    assert.equal(poll.voterCount, 1);
    assert.ok(poll.candidates.every(candidate => candidate.addedById === "account"));
    const choices = poll.candidates.filter(candidate => candidate.isMyVote);
    if (poll.title === "multiple") {
      assert.deepEqual(choices.map(choice => choice.movie.id).sort(), ["one", "two"]);
    } else if (poll.title === "anonymous") {
      assert.deepEqual(choices.map(choice => choice.movie.id), ["one"]);
      assert.ok(poll.candidates.every(candidate => candidate.voterIds === null));
    } else {
      assert.deepEqual(choices.map(choice => choice.movie.id), ["two"]);
    }
  }
});

test("신고·제한, 칭호, 북마크와 티어표를 보존하고 공개 기본 티어표의 자동 추가는 중단한다", async (context) => {
  const { db, mergeAndRemoveGuest } = await prepareMerge(context, ["peer"]);
  await db.exec(`
    INSERT INTO moviemo.member_reports (reporter_id, target_user_id, target_type, target_id, reason) VALUES
      ('guest', 'account', 'profile', '', 'other'), ('guest', 'peer', 'profile', '', 'abuse'),
      ('account', 'peer', 'profile', '', 'spam'), ('peer', 'guest', 'review', 'view-1', 'privacy');
    INSERT INTO moviemo.contribution_restrictions (case_id, user_id, expires_at)
      VALUES (gen_random_uuid(), 'guest', now() + interval '1 day');
    INSERT INTO moviemo.user_achievements (user_id, title_id) VALUES ('guest', 'guest-title');
    INSERT INTO moviemo.list_bookmarks (user_id, curated_id)
      VALUES ('guest', 'one'), ('account', 'one'), ('guest', 'two');
    INSERT INTO moviemo.tier_lists (id, owner_id, title, ranks, is_default, visibility) VALUES
      (gen_random_uuid(), 'guest', 'guest', '[]', true, 'public'),
      (gen_random_uuid(), 'account', 'account', '[]', true, 'private');
  `);

  await mergeAndRemoveGuest();
  const reports = await db.query(
    "SELECT reporter_id, target_user_id, reason FROM moviemo.member_reports ORDER BY reporter_id",
  );
  assert.deepEqual(reports.rows, [
    { reporter_id: "account", target_user_id: "peer", reason: "spam" },
    { reporter_id: "peer", target_user_id: "account", reason: "privacy" },
  ]);
  const restricted = await db.query("SELECT moviemo.members_blocked(NULL, 'account') AS hidden");
  assert.deepEqual(restricted.rows, [{ hidden: true }]);
  const titles = await db.query(
    "SELECT title_id FROM moviemo.user_achievements WHERE user_id = 'account' ORDER BY title_id",
  );
  assert.deepEqual(titles.rows, [{ title_id: "first-seat" }, { title_id: "guest-title" }]);
  const bookmarks = await db.query("SELECT user_id, curated_id FROM moviemo.list_bookmarks ORDER BY curated_id");
  assert.deepEqual(bookmarks.rows, [
    { user_id: "account", curated_id: "one" }, { user_id: "account", curated_id: "two" },
  ]);
  const tiers = await db.query("SELECT owner_id, title, is_default FROM moviemo.tier_lists ORDER BY title");
  assert.deepEqual(tiers.rows, [
    { owner_id: "account", title: "account", is_default: true },
    { owner_id: "account", title: "guest", is_default: false },
  ]);
});
