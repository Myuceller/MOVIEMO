import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PATCH } from "../src/app/api/social/route";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { createArchiveRepository } from "../src/server/archive/repository";
import type { DatabasePool } from "../src/server/db/pool";
import { createPublicReader } from "../src/server/social/public-repository";
import { readOwnProfile, readSocialProfile, replaceAvatar } from "../src/server/social/repository";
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
  return { db, readPublicFeed: createPublicReader(() => pool), archive: createArchiveRepository(() => pool) };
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
  const expectedSharing = { collectionVisibility: "private", shareRatings: true, shareReviews: true };
  for (const changes of [
    {}, null, { displayName: null }, { collectionVisibility: null },
    { shareRatings: null }, { shareReviews: "false" }, { shareRatings: 1, shareReviews: false },
    { expectedSharing }, { shareReviews: true }, { shareRatings: true },
    { shareRatings: false, collectionVisibility: "public" },
    { shareReviews: true, expectedSharing: { collectionVisibility: "private", shareRatings: true } },
    { shareRatings: true, expectedSharing: { ...expectedSharing, shareRatings: "true" } },
    { shareRatings: true, expectedSharing: { ...expectedSharing, userId: "other" } },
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

test("서로 다른 기기에서 공개 설정을 바꾸면 먼저 저장한 내용만 반영하고 다시 확인을 요청한다", async context => {
  await setupProfileApi(context);
  const expectedSharing = { collectionVisibility: "friends", shareRatings: false, shareReviews: false };
  assert.equal((await updateProfile({
    displayName: "별빛", ...expectedSharing,
    expectedSharing: { collectionVisibility: "private", shareRatings: true, shareReviews: true },
  })).status, 200);

  // 같은 프로필로 한쪽은 전체 공개, 다른 쪽은 친구에게 별점을 공개하려던 상황이다.
  const attempts = await Promise.all([
    updateProfile({ collectionVisibility: "public", expectedSharing }),
    updateProfile({ shareRatings: true, expectedSharing }),
  ]);
  assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409]);
  const conflict = attempts.find(response => response.status === 409);
  assert.ok(conflict);
  assert.deepEqual((await conflict.json()).error, {
    code: "SHARING_CHANGED",
    message: "다른 기기에서 공개 설정이 바뀌었어요. 다시 불러온 뒤 확인해 주세요.",
  });
  const saved = await readOwnProfile(userId);
  assert.equal(saved.shareRatings, attempts[1].ok);
  assert.equal(saved.shareReviews, false);
  assert.equal(saved.collectionVisibility, attempts[0].ok ? "public" : "friends");

  const refreshed = {
    collectionVisibility: saved.collectionVisibility,
    shareRatings: saved.shareRatings,
    shareReviews: saved.shareReviews,
  };
  for (const staleField of [
    { collectionVisibility: "private" }, { shareRatings: !saved.shareRatings }, { shareReviews: true },
  ]) {
    const response = await updateProfile({
      displayName: "오래된 화면", shareReviews: true, expectedSharing: { ...refreshed, ...staleField },
    });
    assert.equal(response.status, 409);
    assert.deepEqual(await readOwnProfile(userId), saved);
  }
  const retry = await updateProfile({ shareReviews: true, expectedSharing: refreshed });
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), { ...saved, shareReviews: true });
});

test("전체 공개에서 별점과 리뷰를 따로 숨겨도 통계 캐시와 검색 결과가 새 설정을 따른다", async context => {
  const { archive, readPublicFeed } = await setupProfileApi(context);
  const original = await updateProfile({ displayName: "별빛", collectionVisibility: "public" });
  assert.equal(original.status, 200);
  const movie = normalizeMovie(movies[0]);
  await archive.writeLog(userId, {
    revision: 0, movie,
    log: {
      id: "test", movieId: movie.id, rating: 4.5, review: "결말 이야기", spoiler: true,
      watchedOn: "", themes: {}, createdAt: "2026-12-01T12:00:00.000Z",
    },
  });
  const publicProfile = () => readPublicFeed({ q: "", profile: userId });
  const search = () => readPublicFeed({ q: "별빛" }, "viewer");
  const initial = await publicProfile();
  assert.equal(initial.profiles[0].ratedCount, 1);
  assert.equal(initial.profiles[0].reviewCount, 1);
  assert.deepEqual(await search(), initial);

  assert.equal((await updateProfile({ shareReviews: false })).status, 200);
  const ratingsOnly = await publicProfile();
  assert.equal(ratingsOnly.records[0].rating, 4.5);
  assert.equal(ratingsOnly.records[0].review, "");
  assert.equal(ratingsOnly.records[0].spoiler, false);
  assert.equal(ratingsOnly.profiles[0].reviewCount, 0);
  assert.equal(ratingsOnly.profiles[0].shareReviews, false);
  assert.equal(ratingsOnly.profiles[0].ratedCount, 1);
  assert.deepEqual(await search(), ratingsOnly);

  const switchToReviews = await updateProfile({
    shareReviews: true, shareRatings: false,
    expectedSharing: { collectionVisibility: "public", shareRatings: true, shareReviews: false },
  });
  assert.equal(switchToReviews.status, 200);
  const reviewsOnly = await publicProfile();
  assert.equal(reviewsOnly.records[0].rating, null);
  assert.equal(reviewsOnly.records[0].review, "결말 이야기");
  assert.equal(reviewsOnly.records[0].spoiler, true);
  assert.equal(reviewsOnly.profiles[0].ratedCount, 0);
  assert.equal(reviewsOnly.profiles[0].shareRatings, false);
  assert.equal(reviewsOnly.profiles[0].reviewCount, 1);
  assert.deepEqual(await search(), reviewsOnly);
  const otherMember = await readSocialProfile("viewer", userId);
  assert.equal(otherMember.records[0].rating, null);
  assert.equal(otherMember.profile.ratedCount, null);
  assert.equal(otherMember.taste?.topRated, null);
  assert.equal(otherMember.taste?.averageRating, null);

  const renamed = await updateProfile({ displayName: "별빛2" });
  assert.equal((await renamed.json()).shareRatings, false);
  const { profile } = await replaceAvatar(userId, null);
  assert.equal(profile.shareRatings, false);
  assert.equal(profile.shareReviews, true);
  assert.deepEqual(profile, await readOwnProfile(userId));
  const showRatings = await updateProfile({
    shareRatings: true,
    expectedSharing: { collectionVisibility: "public", shareRatings: false, shareReviews: true },
  });
  assert.equal(showRatings.status, 200);
  assert.equal((await publicProfile()).profiles[0].ratedCount, 1);
});
