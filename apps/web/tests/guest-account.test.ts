import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { GET as readAccount } from "../src/app/api/auth/me/route";
import { GET as readArchive, PUT as saveArchive } from "../src/app/api/archive/route";
import { POST as merge } from "../src/app/api/archive/merge/route";
import { GET as readGroups, POST as changeGroup } from "../src/app/api/groups/route";
import { GET as readProfile } from "../src/app/api/profile/route";
import { GET as readFriends, PATCH as changeProfile, PUT as changeFriend } from "../src/app/api/social/route";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { signupConsentKey, signupPolicy } from "../src/lib/signup-policy";
import type { DatabasePool } from "../src/server/db/pool";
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
  return { db, anonymousUsers, consentedUsers };
}

function request(token: string, method = "GET", body?: unknown, path = "/api/archive") {
  return new Request("https://example.test" + path, {
    method, body: JSON.stringify(body),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
  });
}

function combine(sourceToken: string = guest, targetToken: string = member, scope = "account") {
  const transfer = request(targetToken, "POST");
  transfer.headers.set("X-Merge-Scope", scope);
  if (sourceToken) transfer.headers.set("X-Anonymous-Authorization", "Bearer " + sourceToken);
  return merge(transfer);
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

test("앱 게스트도 친구에게 별점과 리뷰를 따로 숨기고, 계정 병합 후에도 숨긴 내용을 보호한다", async t => {
  await setup(t);
  await addFriendAndGroup(guest);
  const viewing = snapshot("감상 내용");
  viewing.archive.logs = [{ ...viewing.archive.logs[0], spoiler: true }];
  assert.equal((await saveArchive(request(guest, "PUT", viewing))).status, 200);
  const profileOf = async (viewerId: string, ownerId = guest) => {
    const response = await readFriends(request(viewerId, "GET", undefined, "/api/social?profile=" + ownerId));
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
  assert.equal((await changeProfile(request(member, "PATCH", {
    collectionVisibility: "friends", shareRatings: false, expectedSharing: privateDefaults,
  }))).status, 200);
  assert.equal((await combine()).status, 200);
  const merged = await (await readProfile(request(member))).json();
  assert.equal(merged.shareRatings, false);
  assert.equal(merged.shareReviews, false);
  const afterMerge = await profileOf(friend, member);
  assert.equal(afterMerge.records[0].rating, null);
  assert.equal(afterMerge.records[0].review, "");
  assert.equal((await profileOf(member, member)).records[0].review, "감상 내용");
});

test("두 토큰과 병합 범위·가입 동의·실제 DB의 익명 상태를 검증한다", async t => {
  const { db } = await setup(t);
  assert.equal((await combine("")).status, 401);
  assert.equal((await combine(guest, member, "archive")).status, 400);
  assert.equal((await combine(member, friend)).status, 409);
  assert.equal((await combine(guest, upgraded)).status, 401);
  assert.equal((await combine(guest, "missing-consent")).status, 403);
  await db.query("UPDATE auth.users SET is_anonymous = false WHERE id = $1", [guest]);
  assert.equal((await combine()).status, 409);
  await db.query("INSERT INTO moviemo.pending_account_cleanups(user_id) VALUES ($1)", [member]);
  assert.equal((await combine(upgraded)).status, 409);
  assert.deepEqual((await db.query("SELECT * FROM moviemo.archive_owners")).rows, []);
});

test("병합은 한 번만 반영하고 실패 시 기록·친구·그룹을 함께 되돌린다", async t => {
  const { db } = await setup(t);
  const groupId = await addFriendAndGroup(guest);
  assert.equal((await saveArchive(request(guest, "PUT", snapshot("기기의 감상")))).status, 200);
  assert.equal((await saveArchive(request(member, "PUT", snapshot("기존 감상")))).status, 200);
  await db.query(`INSERT INTO moviemo.member_reports (reporter_id, target_user_id, target_type, target_id, reason)
     VALUES ($1, $2, 'review', 'collision', 'spam')`, [friend, guest]);
  await db.exec(`CREATE FUNCTION fail_merge() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'rollback'; END $$;
    CREATE TRIGGER fail_merge BEFORE DELETE ON moviemo.profiles FOR EACH ROW EXECUTE FUNCTION fail_merge();`);
  assert.ok((await combine()).status >= 500);
  await assertFriendAndGroup(guest, groupId);
  assert.deepEqual((await (await readArchive(request(guest))).json()).archive, snapshot("기기의 감상").archive);
  assert.deepEqual((await (await readArchive(request(member))).json()).archive, snapshot("기존 감상").archive);
  await db.exec("DROP TRIGGER fail_merge ON moviemo.profiles");

  assert.deepEqual(await (await combine()).json(), { merged: true });
  assert.deepEqual(await (await combine()).json(), { merged: true });
  const conflict = await combine(guest, friend);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).error.code, "ARCHIVE_ALREADY_MERGED");
  await assertFriendAndGroup(member, groupId);
  const { archive, revision } = await (await readArchive(request(member))).json();
  assert.equal(revision, 2);
  assert.equal(archive.catalog.length, 1);
  assert.equal(archive.watchlist.length, 1);
  assert.deepEqual(archive.logs.map((log: { review: string }) => log.review), ["기존 감상", "같은 관람", "기기의 감상"]);
  const report = await db.query("SELECT target_user_id, target_id FROM moviemo.member_reports");
  assert.deepEqual(report.rows, [{ target_user_id: member, target_id: archive.logs[2].id }]);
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
