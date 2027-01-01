import assert from "node:assert/strict";
import { test } from "node:test";
import type { FriendshipAction, SocialList, SocialSummary, SocialTab } from "@moviemo/types";
import { GET, PUT } from "../src/app/api/social/route";
import type { DatabasePool } from "../src/server/db/pool";
import { getSupabaseAuth } from "../src/server/supabase/auth";
import { createCleanupDatabase } from "./cleanup-database";

const endpoint = "https://example.test/api/social";

async function readDirectory(userId: string, tab: SocialTab, query = "") {
  const params = new URLSearchParams({ tab, q: query });
  const response = await GET(new Request(`${endpoint}?${params}`, {
    headers: { authorization: `Bearer ${userId}` },
  }));
  assert.equal(response.status, 200);
  const { users }: SocialList = await response.json();
  return users.map(({ id, friendship }) => ({ id, friendship }));
}

async function incomingCount(userId: string) {
  const response = await GET(new Request(endpoint + "?tab=summary", {
    headers: { authorization: `Bearer ${userId}` },
  }));
  assert.equal(response.status, 200);
  const summary: SocialSummary = await response.json();
  return summary.incomingRequests;
}

async function changeFriendship(actor: string, target: string, action: FriendshipAction, expectedStatus = 200) {
  const response = await PUT(new Request(endpoint, {
    method: "PUT",
    headers: { authorization: `Bearer ${actor}`, "content-type": "application/json" },
    body: JSON.stringify({ userId: target, action }),
  }));
  assert.equal(response.status, expectedStatus, `${actor} → ${target} (${action})`);
}

test("친구 요청을 양쪽에서 확인하고 취소·거절·수락하면 목록과 알림도 갱신된다", async context => {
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
  context.mock.method(getSupabaseAuth(), "getUser", async (id: string) => ({
    data: { user: { id, created_at: "2025-01-01T00:00:00Z", is_anonymous: false } },
    error: null,
  }));
  await db.exec(`INSERT INTO moviemo.profiles (user_id, display_name) VALUES
    ('sender', '여름밤'), ('receiver', '영화산책'), ('other', '제삼자')`);

  assert.equal((await PUT(new Request(endpoint, { method: "PUT" }))).status, 401);
  await changeFriendship("sender", "sender", "request", 400);
  assert.deepEqual(await readDirectory("sender", "discover", "영화산책"), [{ id: "receiver", friendship: "none" }]);
  for (const action of ["cancel", "decline", "accept"] as const) {
    await changeFriendship("sender", "receiver", "request");
    await changeFriendship("sender", "receiver", "request");
    assert.deepEqual(await readDirectory("sender", "outgoing"), [{ id: "receiver", friendship: "outgoing" }]);
    assert.deepEqual(await readDirectory("receiver", "incoming"), [{ id: "sender", friendship: "incoming" }]);
    assert.equal(await incomingCount("receiver"), 1);
    assert.equal(await incomingCount("sender"), 0);
    assert.deepEqual(await readDirectory("other", "incoming"), []);
    assert.deepEqual(await readDirectory("receiver", "friends"), []);
    await changeFriendship("sender", "receiver", "accept", 409);
    await changeFriendship("receiver", "sender", "cancel", 409);
    await changeFriendship("other", "sender", "accept", 409);

    if (action === "cancel") await changeFriendship("sender", "receiver", action);
    else await changeFriendship("receiver", "sender", action);
    assert.deepEqual(await readDirectory("sender", "outgoing"), []);
    assert.deepEqual(await readDirectory("receiver", "incoming"), []);
    assert.equal(await incomingCount("receiver"), 0);
    const accepted = action === "accept";
    assert.deepEqual(await readDirectory("sender", "friends"), accepted ? [{ id: "receiver", friendship: "friends" }] : []);
    assert.deepEqual(await readDirectory("receiver", "friends"), accepted ? [{ id: "sender", friendship: "friends" }] : []);
  }
});
