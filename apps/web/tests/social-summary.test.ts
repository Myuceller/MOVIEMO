import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createGroupRepository } from "../src/server/groups/repository";
import { readSocialProfile, readSocialSummary, saveFriendship } from "../src/server/social/repository";

async function createFriendshipFixture(context: TestContext) {
  const database = new PGlite();
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return database.query<T>(sql, values);
          const results = await database.exec(sql);
          return { rows: (results.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  const globalDatabase = globalThis as typeof globalThis & { moviemoPool?: unknown };
  const previousPool = globalDatabase.moviemoPool;
  globalDatabase.moviemoPool = pool;
  context.after(async () => {
    globalDatabase.moviemoPool = previousPool;
    await database.close();
  });
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  await database.exec(`
    INSERT INTO moviemo.profiles (user_id, display_name) VALUES
      ('owner', '모임장'), ('recipient', '초대받은 친구'), ('other', '다른 친구');
    INSERT INTO moviemo.friendships (requester_id, recipient_id, status) VALUES
      ('owner', 'recipient', 'accepted'), ('owner', 'other', 'accepted'), ('other', 'recipient', 'pending');
  `);
  const groups = createGroupRepository(() => pool);
  async function createGroup(ownerId: string, name: string, invitees: string[]) {
    const group = await groups.applyAction(ownerId, { action: "create", name, invitees });
    assert.ok("id" in group && group.id);
    return group.id;
  }
  return { database, groups, createGroup };
}

test("친구 탭 알림은 내가 응답하지 않은 그룹 초대와 친구 요청을 각각 센다", async (context) => {
  const { groups } = await createFriendshipFixture(context);
  const first = await groups.applyAction("owner", { action: "create", name: "첫 모임", invitees: ["recipient", "other"] });
  const second = await groups.applyAction("owner", { action: "create", name: "두 번째 모임", invitees: ["recipient"] });
  assert.ok("id" in first && first.id);
  assert.ok("id" in second && second.id);
  assert.deepEqual(await readSocialSummary("recipient"), { incomingRequests: 1, incomingGroupInvitations: 2 });
  assert.deepEqual(await readSocialSummary("owner"), { incomingRequests: 0, incomingGroupInvitations: 0 });

  await groups.applyAction("recipient", { action: "accept", groupId: first.id });
  assert.deepEqual(await readSocialSummary("recipient"), { incomingRequests: 1, incomingGroupInvitations: 1 });
  await groups.applyAction("recipient", { action: "decline", groupId: second.id });
  assert.deepEqual(await readSocialSummary("recipient"), { incomingRequests: 1, incomingGroupInvitations: 0 });
  assert.deepEqual(await readSocialSummary("other"), { incomingRequests: 0, incomingGroupInvitations: 1 });
});

test("친구 삭제는 서로 주고받은 초대만 취소하고 이미 가입한 그룹은 유지한다", async (context) => {
  const { database, groups, createGroup } = await createFriendshipFixture(context);
  const joinedId = await createGroup("owner", "함께 가입한 모임", ["recipient"]);
  await groups.applyAction("recipient", { action: "accept", groupId: joinedId });
  const outgoingId = await createGroup("owner", "보낸 초대", ["recipient", "other"]);
  const incomingId = await createGroup("recipient", "받은 초대", ["owner"]);

  const { profile } = await readSocialProfile("owner", "recipient");
  assert.deepEqual(profile.commonGroupNames, ["함께 가입한 모임"]);
  assert.deepEqual((await readSocialProfile("owner", "other")).profile.commonGroupNames, []);

  await saveFriendship("recipient", "owner", "remove");
  const pending = await database.query(
    "SELECT user_id, invited_by FROM moviemo.group_members WHERE status = 'invited'",
  );
  assert.deepEqual(pending.rows, [{ user_id: "other", invited_by: "owner" }]);
  assert.deepEqual((await groups.overview("owner")).invitations, []);
  assert.deepEqual((await groups.overview("recipient")).invitations, []);
  assert.equal((await readSocialSummary("recipient")).incomingGroupInvitations, 0);
  assert.equal((await readSocialSummary("owner")).incomingGroupInvitations, 0);
  assert.equal((await readSocialSummary("other")).incomingGroupInvitations, 1);
  assert.deepEqual((await readSocialProfile("owner", "recipient")).profile.commonGroupNames, []);
  assert.equal((await groups.detail("recipient", joinedId)).members.length, 2);
  await assert.rejects(groups.applyAction("owner", { action: "accept", groupId: incomingId }), {
    code: "GROUP_NOT_FOUND",
  });
  await assert.rejects(groups.applyAction("recipient", { action: "accept", groupId: outgoingId }), {
    code: "GROUP_NOT_FOUND",
  });
  await assert.rejects(groups.applyAction("owner", {
    action: "invite", groupId: outgoingId, invitees: ["recipient"],
  }), { code: "NOT_FRIEND" });
  await groups.applyAction("other", { action: "accept", groupId: outgoingId });
});

test("예전에 남은 초대는 다시 친구가 되어도 사용할 수 없고 새로 초대해야 한다", async (context) => {
  const { database, groups, createGroup } = await createFriendshipFixture(context);
  const groupId = await createGroup("owner", "오래된 초대", ["recipient"]);
  // 이전 버전에서는 친구를 삭제해도 초대 행이 남았다.
  await database.exec(`
    DELETE FROM moviemo.friendships WHERE requester_id = 'owner' AND recipient_id = 'recipient';
    UPDATE moviemo.group_members SET created_at = '2020-01-01' WHERE status = 'invited';
  `);

  async function assertInvitationExpired() {
    assert.deepEqual((await groups.overview("recipient")).invitations, []);
    assert.deepEqual((await groups.detail("owner", groupId)).pendingInvites, []);
    assert.equal((await readSocialSummary("recipient")).incomingGroupInvitations, 0);
    await assert.rejects(groups.applyAction("recipient", { action: "accept", groupId }), {
      code: "GROUP_NOT_FOUND",
    });
    await assert.rejects(groups.detail("recipient", groupId), { code: "GROUP_NOT_FOUND" });
  }

  await assertInvitationExpired();
  await saveFriendship("recipient", "owner", "request");
  await assertInvitationExpired();
  await saveFriendship("owner", "recipient", "accept");
  await assertInvitationExpired();
  await groups.applyAction("owner", { action: "invite", groupId, invitees: ["recipient"] });
  assert.equal((await readSocialSummary("recipient")).incomingGroupInvitations, 1);
  await groups.applyAction("recipient", { action: "accept", groupId });
  assert.equal((await groups.detail("recipient", groupId)).members.length, 2);
});

test("친구 삭제에 실패하면 그룹 초대 취소도 되돌린다", async (context) => {
  const { database, groups, createGroup } = await createFriendshipFixture(context);
  const groupId = await createGroup("owner", "영화 모임", ["recipient"]);
  await database.exec(`
    CREATE TABLE prevent_friendship_deletion (
      requester_id text, recipient_id text,
      FOREIGN KEY (requester_id, recipient_id) REFERENCES moviemo.friendships
    );
    INSERT INTO prevent_friendship_deletion VALUES ('owner', 'recipient');
  `);
  await assert.rejects(saveFriendship("owner", "recipient", "remove"), {
    code: "FRIENDSHIP_UNAVAILABLE",
  });
  assert.equal((await readSocialSummary("recipient")).incomingGroupInvitations, 1);
  await groups.applyAction("recipient", { action: "accept", groupId });
});
