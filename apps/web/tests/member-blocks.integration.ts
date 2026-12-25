import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Pool, type PoolClient } from "pg";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import { inviteFriends } from "../src/server/groups/invitations";
import { blockMember, unblockMember } from "../src/server/social/blocks";
import { saveFriendship } from "../src/server/social/repository";

// PGlite의 단일 연결에서는 별도 요청이 잠금을 기다리는 상황을 재현할 수 없다.
const socketDirectory = process.env.MOVIEMO_BLOCK_TEST_SOCKET;

async function waitForConflictingLock(client: PoolClient) {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const locks = await client.query(`
      SELECT 1 FROM pg_locks
      WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`);
    if (locks.rows.length) return;
    await delay(10);
  }
  assert.fail("다른 DB 연결이 초대 트랜잭션의 잠금을 기다리지 않았습니다.");
}

test("차단과 동시에 친구 요청 또는 초대가 저장돼도 두 관계는 남지 않는다", { skip: !socketDirectory }, async (context) => {
  assert.ok(socketDirectory?.startsWith("/"), "테스트 전용 로컬 PostgreSQL 소켓이 필요합니다.");
  const pool = new Pool({ host: socketDirectory, database: "moviemo_block_test", statement_timeout: 5000 });
  const globals = globalThis as typeof globalThis & { moviemoPool?: Pool };
  const previousPool = globals.moviemoPool;
  globals.moviemoPool = pool;
  context.after(async () => {
    globals.moviemoPool = previousPool;
    await pool.end();
  });
  const { rows } = await pool.query(`SELECT 1 FROM pg_namespace WHERE nspname IN ('moviemo', 'scenelog')`);
  assert.equal(rows.length, 0, "빈 테스트 DB가 필요합니다.");
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  const actor = { id: "alice", user_metadata: {} };
  const groupId = "10000000-0000-4000-8000-000000000001";
  await pool.query("INSERT INTO moviemo.profiles (user_id, display_name) VALUES ('alice', '관객 하나'), ('bob', '관객 둘')");
  await pool.query("INSERT INTO moviemo.friend_groups (id, name, owner_id) VALUES ($1, '시사회', 'bob')", [groupId]);

  const [request, block] = await Promise.allSettled([
    saveFriendship("bob", "alice", "request"),
    blockMember(actor, "bob"),
  ]);
  assert.equal(block.status, "fulfilled");
  if (request.status === "rejected") assert.equal(request.reason.code, "PROFILE_NOT_FOUND");
  assert.equal((await pool.query("SELECT 1 FROM moviemo.friendships")).rowCount, 0);
  await unblockMember("alice", "bob");
  await pool.query("INSERT INTO moviemo.friendships (requester_id, recipient_id, status) VALUES ('bob', 'alice', 'accepted')");

  // 친구 관계를 공유 잠금한 초대가 아직 커밋되지 않은 동안 다른 연결에서 차단한다.
  const invitation = await pool.connect();
  try {
    await invitation.query("BEGIN");
    await inviteFriends(invitation, groupId, "bob", ["alice"]);
    const blocking = Promise.allSettled([blockMember(actor, "bob")]);
    await waitForConflictingLock(invitation);
    await invitation.query("COMMIT");
    const [result] = await blocking;
    assert.equal(result.status, "fulfilled");
  } finally {
    invitation.release(true);
  }
  assert.equal((await pool.query("SELECT 1 FROM moviemo.member_blocks")).rowCount, 1);
  assert.equal((await pool.query("SELECT 1 FROM moviemo.friendships")).rowCount, 0);
  assert.equal((await pool.query("SELECT 1 FROM moviemo.group_members WHERE status = 'invited'")).rowCount, 0);
});
