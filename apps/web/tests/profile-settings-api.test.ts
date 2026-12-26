import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PATCH } from "../src/app/api/social/route";
import type { DatabasePool } from "../src/server/db/pool";
import { createPublicReader } from "../src/server/social/public-repository";
import { readOwnProfile } from "../src/server/social/repository";
import { getSupabaseAuth } from "../src/server/supabase/auth";
import { createCleanupDatabase } from "./cleanup-database";

const userId = "settings-owner";

async function setupProfileApi(context: TestContext) {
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
  context.mock.method(getSupabaseAuth(), "getUser", async () => ({
    data: { user: { id: userId, created_at: "2025-01-01T00:00:00Z", is_anonymous: false } },
    error: null,
  }));
  return { db, readPublicFeed: createPublicReader(() => pool) };
}

function updateProfile(changes: unknown) {
  return PATCH(new Request("https://example.test/api/social", {
    method: "PATCH",
    headers: { authorization: "Bearer fixture", "content-type": "application/json" },
    body: JSON.stringify(changes),
  }));
}

test("다른 탭에서 비공개로 바꾼 뒤 닉네임만 저장해도 컬렉션은 공개되지 않는다", async context => {
  const { db, readPublicFeed } = await setupProfileApi(context);
  const original = await updateProfile({ displayName: "첫 별명", collectionVisibility: "public" });
  assert.equal(original.status, 200);
  assert.equal((await readPublicFeed({ q: "", profile: userId })).profiles.length, 1);

  const hidden = await updateProfile({ collectionVisibility: "private" });
  assert.equal(hidden.status, 200);
  assert.equal((await hidden.json()).displayName, "첫 별명");

  const rename = await updateProfile({ displayName: " 새 별명 " });
  assert.equal(rename.status, 200);
  const profile = await rename.json();
  assert.equal(profile.displayName, "새 별명");
  assert.equal(profile.collectionVisibility, "private");
  assert.deepEqual(profile, await readOwnProfile(userId));
  await assert.rejects(readPublicFeed({ q: "", profile: userId }), { status: 404 });

  for (const visibility of ["friends", "public"]) {
    const response = await updateProfile({ collectionVisibility: visibility });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ...profile, collectionVisibility: visibility });
    const { rows } = await db.query(
      "SELECT collection_public FROM moviemo.profiles WHERE user_id = $1",
      [userId],
    );
    assert.deepEqual(rows, [{ collection_public: visibility === "public" }]);
  }
});

test("빈 요청, 잘못된 부분 수정과 중복 닉네임은 공개 범위를 포함한 기존 설정을 유지한다", async context => {
  const { db } = await setupProfileApi(context);
  await db.exec("INSERT INTO moviemo.profiles(user_id, display_name) VALUES ('other', '사용 중')");
  const original = await readOwnProfile(userId);
  for (const changes of [
    {}, null, { displayName: null }, { collectionVisibility: null },
    { displayName: " ", collectionVisibility: "public" },
    { displayName: "새 이름", collectionVisibility: "invalid" },
    { userId: "other", collectionVisibility: "public" },
  ]) {
    const response = await updateProfile(changes);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, "INVALID_REQUEST");
  }
  const conflict = await updateProfile({ displayName: "사용 중", collectionVisibility: "public" });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error.code, "NICKNAME_TAKEN");
  assert.deepEqual(await readOwnProfile(userId), original);
});
