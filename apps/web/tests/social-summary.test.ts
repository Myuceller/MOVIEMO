import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createGroupRepository } from "../src/server/groups/repository";
import { readSocialSummary } from "../src/server/social/repository";

test("친구 탭 알림은 내가 응답하지 않은 그룹 초대와 친구 요청을 각각 센다", async (context) => {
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
  const globalDatabase = globalThis as typeof globalThis & { scenelogPool?: unknown };
  const previousPool = globalDatabase.scenelogPool;
  globalDatabase.scenelogPool = pool;
  context.after(async () => {
    globalDatabase.scenelogPool = previousPool;
    await database.close();
  });
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  await database.exec(`
    INSERT INTO scenelog.profiles (user_id, display_name) VALUES
      ('owner', '모임장'), ('recipient', '초대받은 친구'), ('other', '다른 친구');
    INSERT INTO scenelog.friendships (requester_id, recipient_id, status) VALUES
      ('owner', 'recipient', 'accepted'), ('owner', 'other', 'accepted'), ('other', 'recipient', 'pending');
  `);
  const groups = createGroupRepository(() => pool);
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
