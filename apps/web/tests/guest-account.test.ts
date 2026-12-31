import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { GET as readAccount } from "../src/app/api/auth/me/route";
import { GET as readArchive, PUT as saveArchive } from "../src/app/api/archive/route";
import { GET as readLegacyMerge, POST as retryLegacyMerge } from "../src/app/api/archive/merge/route";
import { GET as readGroups, POST as changeGroup } from "../src/app/api/groups/route";
import { GET as readProfile } from "../src/app/api/profile/route";
import { GET as readFriends, PATCH as changeProfile, PUT as changeFriend } from "../src/app/api/social/route";
import sharp from "sharp";
import { GET as readTitles, PUT as equipTitle } from "../src/app/api/achievements/route";
import { POST as createList } from "../src/app/api/lists/route";
import { POST as createTier } from "../src/app/api/tier-lists/route";
import { GET as readTier } from "../src/app/api/tier-lists/[id]/route";
import { POST as createDefault } from "../src/app/api/tier-lists/default/route";
import { POST as uploadPhoto, PATCH as restorePhoto, DELETE as removePhoto } from "../src/app/api/profile/avatar/route";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { signupConsentKey, signupPolicy } from "../src/lib/signup-policy";
import type { DatabasePool } from "../src/server/db/pool";
import { readPublicSocial } from "../src/server/social/public-repository";
import { getSupabaseAuth } from "../src/server/supabase/auth";
import { createCleanupDatabase } from "./cleanup-database";

const guest = randomUUID();
const member = randomUUID();
const friend = randomUUID();
const upgraded = randomUUID();

async function setup(t: TestContext) {
  const { pool, db } = await createCleanupDatabase(t, { enableAuthTriggers: true });
  const globals = globalThis as typeof globalThis & { moviemoPool?: DatabasePool };
  const previousPool = globals.moviemoPool;
  const previousEnv = process.env;
  globals.moviemoPool = pool;
  process.env = {
    ...previousEnv,
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  t.after(() => {
    globals.moviemoPool = previousPool;
    process.env = previousEnv;
  });
  await db.query(`INSERT INTO auth.users (id, is_anonymous)
    VALUES ($1, true), ($2, false), ($3, false), ($4, true)`, [guest, member, friend, upgraded]);

  const anonymousUsers = new Set<string>([guest, upgraded]);
  const consentedUsers = new Set<string>([member, friend]);
  const consent = {
    termsVersion: signupPolicy.termsVersion,
    privacyVersion: signupPolicy.privacyVersion,
    termsAccepted: true,
    privacyAcknowledged: true,
    ageConfirmed: true,
    acceptedAt: "2026-12-29T10:00:00Z",
  };
  t.mock.method(getSupabaseAuth(), "getUser", async (token: string) => {
    const id = token === "missing-consent" ? member : token;
    const isAnonymous = anonymousUsers.has(id);
    const hasConsent = consentedUsers.has(id) && token !== "missing-consent";
    return {
      data: {
        user: {
          id, is_anonymous: isAnonymous,
          created_at: "2026-12-29T08:00:00Z",
          app_metadata: hasConsent ? { [signupConsentKey]: consent } : {},
        },
      },
      error: null,
    };
  });
  async function completeSignup(userId: string) {
    await db.query("UPDATE auth.users SET is_anonymous = false WHERE id = $1", [userId]);
    anonymousUsers.delete(userId);
    consentedUsers.add(userId);
  }
  return { db, anonymousUsers, consentedUsers, completeSignup };
}

function request(token: string, method = "GET", body?: unknown, path = "/api/archive") {
  return new Request("https://example.test" + path, {
    method, body: JSON.stringify(body),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
  });
}

function checkLegacyMerge({
  method = "GET", sourceToken = guest, targetToken = member, scope = "account",
}: { method?: "GET" | "POST"; sourceToken?: string; targetToken?: string; scope?: string } = {}) {
  const statusRequest = request(targetToken, method, undefined, "/api/archive/merge");
  statusRequest.headers.set("X-Merge-Scope", scope);
  if (sourceToken) {
    statusRequest.headers.set("X-Anonymous-Authorization", "Bearer " + sourceToken);
  }
  return method === "POST" ? retryLegacyMerge(statusRequest) : readLegacyMerge(statusRequest);
}

function snapshot(review: string) {
  const movie = normalizeMovie(movies[0]);
  const log = {
    id: "collision", movieId: movie.id, rating: 4.2, watchedOn: "2026-01-01", review,
    themes: {}, spoiler: false, createdAt: "2026-01-01T00:00:00.000Z",
  };
  return {
    revision: 0,
    archive: {
      catalog: [movie], watchlist: [movie.id],
      logs: [log, { ...log, id: "same", review: "같은 관람" }],
    },
  };
}

async function addFriendAndGroup(actor: string) {
  assert.equal((await readProfile(request(friend))).status, 200);
  const sent = await changeFriend(request(actor, "PUT", { userId: friend, action: "request" }));
  assert.equal(sent.status, 200);
  const accepted = await changeFriend(request(friend, "PUT", { userId: actor, action: "accept" }));
  assert.equal(accepted.status, 200);
  const created = await changeGroup(request(actor, "POST", { action: "create", name: "금요일", invitees: [friend] }));
  assert.equal(created.status, 200);
  const { id } = await created.json();
  const joined = await changeGroup(request(friend, "POST", { action: "accept", groupId: id }));
  assert.equal(joined.status, 200);
  return id;
}

async function assertFriendAndGroup(actor: string, groupId: string) {
  const friends = await (await readFriends(request(actor))).json();
  assert.deepEqual(friends.users.map((user: { id: string }) => user.id), [friend]);
  const groups = await (await readGroups(request(actor))).json();
  assert.equal(groups.groups.length, 1);
  assert.equal(groups.groups[0].id, groupId);
  assert.equal(groups.groups[0].ownerId, actor);
  assert.equal(groups.groups[0].memberCount, 2);
}

test("익명 계정은 인증 후에만 친구·그룹을 쓰며, 같은 ID로 가입하면 기록과 관계를 유지한다", async t => {
  const { db, anonymousUsers, consentedUsers } = await setup(t);
  await assert.rejects(db.query("INSERT INTO moviemo.profiles (user_id, display_name) VALUES ($1, '우회')", [guest]),
    { code: "42501" });
  assert.equal((await readGroups(new Request("https://example.test/api/groups"))).status, 401);
  assert.equal((await readAccount(request(upgraded))).status, 401);
  const profile = await (await readProfile(request(upgraded))).json();
  assert.equal(profile.id, upgraded);
  assert.equal(profile.collectionVisibility, "private");
  const groupId = await addFriendAndGroup(upgraded);
  assert.equal((await saveArchive(request(upgraded, "PUT", snapshot("내 기록")))).status, 200);
  await db.query("UPDATE auth.users SET is_anonymous = false WHERE id = $1", [upgraded]);
  anonymousUsers.delete(upgraded);
  assert.equal((await readArchive(request(upgraded))).status, 403);
  assert.equal((await readGroups(request(upgraded))).status, 403);
  consentedUsers.add(upgraded);
  assert.equal((await readAccount(request(upgraded))).status, 200);
  assert.deepEqual(await (await readProfile(request(upgraded))).json(), profile);
  await assertFriendAndGroup(upgraded, groupId);
  assert.deepEqual((await (await readArchive(request(upgraded))).json()).archive, snapshot("내 기록").archive);
});

test("앱 게스트는 친구에게 별점과 리뷰를 따로 숨기고 같은 ID로 가입해도 설정을 유지한다", async t => {
  const { completeSignup } = await setup(t);
  await addFriendAndGroup(guest);
  const viewing = snapshot("감상 내용");
  viewing.archive.logs = [{ ...viewing.archive.logs[0], spoiler: true }];
  assert.equal((await saveArchive(request(guest, "PUT", viewing))).status, 200);
  const profileOf = async (viewerId: string) => {
    const response = await readFriends(request(viewerId, "GET", undefined, "/api/social?profile=" + guest));
    assert.equal(response.status, 200);
    return response.json();
  };
  const feed = async () => {
    const response = await readFriends(request(friend, "GET", undefined, "/api/social?tab=feed"));
    assert.equal(response.status, 200);
    return (await response.json()).records;
  };
  const share = (changes: unknown) => changeProfile(request(guest, "PATCH", changes));
  const original = await (await readProfile(request(guest))).json();
  assert.equal(original.shareRatings, true);
  assert.equal(original.shareReviews, true);
  assert.deepEqual(await feed(), []);
  const privateDefaults = { collectionVisibility: "private", shareRatings: true, shareReviews: true };
  const shareOnlyReviews = await share({
    collectionVisibility: "friends", shareRatings: false, expectedSharing: privateDefaults,
  });
  assert.equal(shareOnlyReviews.status, 200);
  assert.equal((await share({ shareRatings: true, expectedSharing: privateDefaults })).status, 409);
  const reviewsOnly = await profileOf(friend);
  assert.equal(reviewsOnly.profile.ratedCount, null);
  assert.equal(reviewsOnly.profile.reviewCount, 1);
  assert.equal(reviewsOnly.records[0].rating, null);
  assert.equal(reviewsOnly.records[0].review, "감상 내용");
  assert.equal(reviewsOnly.taste.averageRating, null);
  assert.equal(reviewsOnly.taste.topRated, null);
  assert.deepEqual(await feed(), reviewsOnly.records);
  const directory = await (await readFriends(request(friend))).json();
  assert.equal(directory.users[0].ratedCount, null);
  assert.equal(directory.users[0].reviewCount, 1);
  const stranger = await profileOf(member);
  assert.deepEqual(stranger.records, []);
  assert.equal(stranger.taste, null);
  assert.equal(stranger.profile.reviewCount, null);
  const owner = await profileOf(guest);
  assert.equal(owner.records[0].rating, 4.2);
  assert.equal(owner.taste.averageRating, 4.2);
  assert.equal(owner.taste.topRated.rating, 4.2);

  const shareOnlyRatings = await share({
    shareRatings: true, shareReviews: false,
    expectedSharing: { collectionVisibility: "friends", shareRatings: false, shareReviews: true },
  });
  assert.equal(shareOnlyRatings.status, 200);
  const ratingsOnly = await profileOf(friend);
  assert.equal(ratingsOnly.profile.ratedCount, 1);
  assert.equal(ratingsOnly.profile.reviewCount, null);
  assert.equal(ratingsOnly.records[0].rating, 4.2);
  assert.equal(ratingsOnly.records[0].review, "");
  assert.equal(ratingsOnly.records[0].spoiler, false);
  assert.deepEqual(await feed(), ratingsOnly.records);
  assert.equal((await profileOf(guest)).records[0].review, "감상 내용");
  await completeSignup(guest);
  assert.deepEqual((await profileOf(friend)).records, ratingsOnly.records);
  assert.equal((await profileOf(guest)).records[0].review, "감상 내용");
});

test("과거 병합 조회도 두 토큰과 범위, 가입 동의, DB의 실제 계정 상태를 검증한다", async t => {
  const { db } = await setup(t);
  for (const method of ["GET", "POST"] as const) {
    assert.equal((await checkLegacyMerge({ method, sourceToken: "" })).status, 401);
    assert.equal((await checkLegacyMerge({ method, targetToken: "" })).status, 401);
    assert.equal((await checkLegacyMerge({ method, scope: "archive" })).status, 400);
    assert.equal((await checkLegacyMerge({ method, sourceToken: friend })).status, 409);
    assert.equal((await checkLegacyMerge({ method, targetToken: upgraded })).status, 401);
    assert.equal((await checkLegacyMerge({ method, targetToken: "missing-consent" })).status, 403);
    const disabled = await checkLegacyMerge({ method });
    assert.equal(disabled.status, 410);
    assert.equal((await disabled.json()).error.code, "ACCOUNT_MERGE_DISABLED");
  }
  await db.query("UPDATE auth.users SET is_anonymous = false WHERE id = $1", [guest]);
  assert.equal((await checkLegacyMerge()).status, 409);
  await db.query("INSERT INTO moviemo.pending_account_cleanups(user_id) VALUES ($1)", [member]);
  assert.equal((await checkLegacyMerge({ sourceToken: upgraded })).status, 409);
  assert.deepEqual((await db.query("SELECT * FROM moviemo.archive_owners")).rows, []);
  assert.deepEqual((await db.query("SELECT * FROM moviemo.profiles")).rows, []);
});

test("구버전의 병합 요청과 결과 조회는 두 계정의 기록, 친구, 그룹, 공개 설정을 변경하지 않는다", async t => {
  await setup(t);
  const groupId = await addFriendAndGroup(guest);
  const guestArchive = snapshot("비공개 감상");
  const memberArchive = snapshot("기존 감상");
  assert.equal((await saveArchive(request(guest, "PUT", guestArchive))).status, 200);
  assert.equal((await saveArchive(request(member, "PUT", memberArchive))).status, 200);
  assert.equal((await changeProfile(request(member, "PATCH", { collectionVisibility: "public" }))).status, 200);

  for (const method of ["POST", "GET"] as const) {
    const disabled = await checkLegacyMerge({ method });
    assert.equal(disabled.status, 410);
    assert.equal((await disabled.json()).error.code, "ACCOUNT_MERGE_DISABLED");
    assert.equal(disabled.headers.get("Cache-Control"), "no-store");
  }
  await assertFriendAndGroup(guest, groupId);
  assert.deepEqual((await (await readFriends(request(member))).json()).users, []);
  assert.deepEqual((await (await readGroups(request(member))).json()).groups, []);
  assert.equal((await (await readProfile(request(guest))).json()).collectionVisibility, "private");
  assert.equal((await (await readProfile(request(member))).json()).collectionVisibility, "public");
  assert.deepEqual(await (await readArchive(request(guest))).json(), { ...guestArchive, revision: 1 });
  assert.deepEqual(await (await readArchive(request(member))).json(), { ...memberArchive, revision: 1 });

  const publicFeed = await readPublicSocial({ q: "", page: 1 });
  const publicReviews = publicFeed.records.map(record => record.review).sort();
  assert.deepEqual(publicReviews, memberArchive.archive.logs.map(log => log.review).sort());

  assert.equal((await changeProfile(request(member, "PATCH", { collectionVisibility: "friends" }))).status, 200);
  const profileRequest = request(friend, "GET", undefined, "/api/social?profile=" + member);
  const memberViewedByGuestFriend = await readFriends(profileRequest);
  assert.equal(memberViewedByGuestFriend.status, 200);
  assert.deepEqual((await memberViewedByGuestFriend.json()).records, []);
});

test("이미 완료한 병합은 같은 두 계정에서만 확인하고 원본 계정을 다시 만들 수 없다", async t => {
  const { db } = await setup(t);
  await db.query("INSERT INTO moviemo.archive_owners (user_id, merged_into_user_id) VALUES ($1, $2), ($2, NULL)",
    [guest, member]);

  for (const method of ["GET", "POST"] as const) {
    const completed = await checkLegacyMerge({ method });
    assert.equal(completed.status, 200);
    assert.equal(completed.headers.get("Cache-Control"), "private, no-store");
    assert.deepEqual(await completed.json(), { merged: true });
    const conflict = await checkLegacyMerge({ method, targetToken: friend });
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).error.code, "ARCHIVE_ALREADY_MERGED");
  }
  assert.equal((await readProfile(request(guest))).status, 409);
  assert.equal((await readGroups(request(guest))).status, 409);
  await assert.rejects(db.exec(`BEGIN;
    SELECT set_config('moviemo.verified_guest_id', '${guest}', true);
    INSERT INTO moviemo.profiles (user_id, display_name) VALUES ('${guest}', '늦은 생성');`), { code: "55000" });
  await db.exec("ROLLBACK");
  assert.equal((await saveArchive(request(guest, "PUT", snapshot("지연된 저장")))).status, 409);
  await assert.rejects(db.query("UPDATE moviemo.archive_owners SET revision = revision + 1 WHERE user_id = $1", [guest]),
    { code: "55000" });
  assert.deepEqual((await db.query("SELECT 1 FROM moviemo.profiles WHERE user_id = $1", [guest])).rows, []);
});

test("익명 목록 저장 응답이 유실돼도 같은 ID로 가입하면 재시도 시 같은 목록을 돌려준다", async t => {
  const { db, completeSignup } = await setup(t);
  const tier = { title: "내 티어", visibility: "private", ranks: [{ id: "a", name: "A" }], items: [] };
  const list = { title: "내 영화", description: "", visibility: "private", items: [] };
  const key = randomUUID();
  function createRequest(actor: string, content: unknown) {
    const req = request(actor, "POST", content);
    req.headers.set("Idempotency-Key", key);
    return req;
  }
  assert.equal((await createList(new Request("https://example.test/api/lists", { method: "POST" }))).status, 401);
  const firstTier = await createDefault(createRequest(guest, tier));
  assert.equal(firstTier.status, 200);
  const tierId = (await firstTier.json()).id;
  const retried = await createTier(createRequest(guest, tier));
  assert.equal(retried.status, 201);
  assert.equal((await retried.json()).id, tierId);
  const firstList = await createList(createRequest(guest, list));
  assert.equal(firstList.status, 201);
  const listId = (await firstList.json()).id;
  assert.equal((await (await createList(createRequest(guest, list))).json()).id, listId);
  assert.equal((await createList(createRequest(guest, { ...list, title: "변경" }))).status, 409);
  assert.notEqual((await (await createList(createRequest(friend, list))).json()).id, listId);
  assert.equal((await equipTitle(request(guest, "PUT", { titleId: "movies-1000" }))).status, 403);
  assert.equal((await equipTitle(request(guest, "PUT", { titleId: "first-seat" }))).status, 200);
  assert.equal((await readTitles(request(guest))).status, 200);
  await completeSignup(guest);
  assert.equal((await (await createList(createRequest(guest, list))).json()).id, listId);
  assert.equal((await (await createTier(createRequest(guest, tier))).json()).id, tierId);
  assert.deepEqual((await db.query("SELECT id FROM moviemo.tier_lists WHERE owner_id = $1", [guest])).rows, [{ id: tierId }]);
  assert.deepEqual((await db.query("SELECT id FROM moviemo.film_lists WHERE owner_id = $1", [guest])).rows, [{ id: listId }]);
  assert.equal((await readTitles(request(guest))).status, 200);
});

test("게스트 사진은 따로 보관하고 과거 병합으로 남긴 사진만 소유자가 선택하거나 지운다", async t => {
  const { db } = await setup(t);
  process.env.SUPABASE_SECRET_KEY = "local-only";
  const removed: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    assert.ok(req.url.startsWith("https://auth.example.test/storage/v1/object/profile-avatars"));
    if (req.method === "DELETE") {
      removed.push(...(await req.json()).prefixes);
      return Response.json([]);
    }
    return Response.json({ Key: "test" });
  });
  const image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } }).png().toBuffer();
  async function upload(actor: string) {
    const body = new FormData();
    body.append("file", new Blob([new Uint8Array(image)], { type: "image/png" }), "photo.png");
    const req = new Request("https://example.test/api/profile/avatar", {
      method: "POST", body, headers: { Authorization: "Bearer " + actor },
    });
    return uploadPhoto(req);
  }
  for (let i = 0; i < 5; i++) assert.equal((await upload(guest)).status, 200);
  const guestPhoto = (await (await upload(guest)).json()).avatarUrl;
  assert.ok(guestPhoto.includes(guest));
  assert.equal((await upload(guest)).status, 429);
  const memberPhoto = (await (await upload(member)).json()).avatarUrl;
  assert.ok(memberPhoto.includes(member));
  removed.length = 0;
  assert.equal((await checkLegacyMerge({ method: "POST" })).status, 410);
  assert.equal((await restorePhoto(request(member, "PATCH", { sourceId: guest }))).status, 404);
  const legacySource = randomUUID();
  const legacyPath = legacySource + "/" + randomUUID() + ".webp";
  await db.query(
    "INSERT INTO moviemo.merged_avatar_folders (source_id, owner_id, saved_path) VALUES ($1, $2, $3)",
    [legacySource, member, legacyPath],
  );
  const profile = await (await readProfile(request(member))).json();
  assert.equal(profile.avatarUrl, memberPhoto);
  assert.equal(profile.savedAvatars.length, 1);
  assert.equal(profile.savedAvatars[0].sourceId, legacySource);
  assert.ok(profile.savedAvatars[0].url.endsWith(legacyPath));
  assert.equal((await restorePhoto(request(friend, "PATCH", { sourceId: legacySource }))).status, 404);
  assert.deepEqual(removed, []);
  const selected = await restorePhoto(request(member, "PATCH", { sourceId: legacySource }));
  assert.equal((await selected.json()).avatarUrl, profile.savedAvatars[0].url);
  assert.equal((await removePhoto(request(member, "DELETE"))).status, 200);
  assert.deepEqual(removed, [memberPhoto.split("profile-avatars/")[1], legacyPath]);
  assert.equal((await (await readProfile(request(guest))).json()).avatarUrl, guestPhoto);
});

test("구버전 요청으로 게스트 평가가 기존 회원 보관함이나 공개 기본표에 들어가지 않는다", async t => {
  await setup(t);
  const content = { title: "공개 기본표", visibility: "public", ranks: [{ id: "S", name: "S" }], items: [] };
  const created = await createDefault(request(member, "POST", content));
  assert.equal(created.status, 200);
  const { id } = await created.json();
  const original = snapshot("비공개 평가");
  assert.equal((await saveArchive(request(guest, "PUT", original))).status, 200);
  assert.equal((await checkLegacyMerge({ method: "POST" })).status, 410);
  const archive = await (await readArchive(request(member))).json();
  assert.deepEqual(archive.archive.logs, []);
  const viewer = new Request("https://example.test/api/tier-lists/" + id);
  const shared = await readTier(viewer, { params: Promise.resolve({ id }) });
  assert.equal(shared.status, 200);
  assert.deepEqual((await shared.json()).items, []);
});

test("같은 ID로 가입하면 게스트가 장착한 칭호와 사진, 보유율을 유지한다", async t => {
  const { db, completeSignup } = await setup(t);
  assert.equal((await readProfile(request(member))).status, 200);
  assert.equal((await saveArchive(request(guest, "PUT", snapshot("첫 리뷰")))).status, 200);
  const path = guest + "/" + randomUUID() + ".webp";
  await db.query("UPDATE moviemo.profiles SET avatar_path = $1 WHERE user_id = $2", [path, guest]);
  const equipped = await equipTitle(request(guest, "PUT", { titleId: "first-scene" }));
  assert.equal(equipped.status, 200);
  const before = await equipped.json();
  assert.equal(before.equippedTitle, "first-scene");
  assert.equal(before.population.totalMembers, 2);
  await completeSignup(guest);
  const profile = await (await readProfile(request(guest))).json();
  assert.equal(profile.equippedTitle, "first-scene");
  assert.ok(profile.avatarUrl.endsWith(path));
  assert.equal(profile.savedAvatars, undefined);
  const after = await (await readTitles(request(guest))).json();
  assert.equal(after.population.totalMembers, 2);
  const title = after.achievements.find((item: { id: string }) => item.id === "first-scene");
  assert.equal(title.holderCount, 1);
  assert.equal(title.unlockedAt, before.achievements.find((item: { id: string }) => item.id === title.id).unlockedAt);
});
