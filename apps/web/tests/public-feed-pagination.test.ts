import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { GET } from "../src/app/api/public/social/route";
import { GET as search } from "../src/app/api/search/route";
import { GET as readSocial } from "../src/app/api/social/route";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createPublicReader } from "../src/server/social/public-repository";
import { getSupabaseAuth } from "../src/server/supabase/auth";
import type { PublicSocial } from "../src/types/public-social";
import type { SearchResponse } from "../src/types/search";

async function createFeedDatabase(t: TestContext) {
  const database = new PGlite();
  t.after(() => database.close());
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          const result = values
            ? await database.query<T>(sql, values)
            : (await database.exec(sql)).at(-1);
          return { rows: (result?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  return { database, pool, readFeed: createPublicReader(() => pool) };
}

async function addProfile(database: PGlite, userId: string, displayName: string) {
  await database.query("INSERT INTO moviemo.archive_owners (user_id) VALUES ($1)", [userId]);
  await database.query(`INSERT INTO moviemo.profiles (user_id, display_name, collection_visibility)
    VALUES ($1, $2, 'public')`, [userId, displayName]);
  await database.query(`INSERT INTO moviemo.archive_movies (user_id, movie_id, position, metadata)
    VALUES ($1, '1', 0, '{"id":"1","title":"영화"}')`, [userId]);
}

async function addTimedRecords(database: PGlite, userId: string, count: number, startTime: string) {
  await database.query(`INSERT INTO moviemo.viewing_logs (user_id, id, movie_id, position, review, spoiler, created_at)
    SELECT $1, n::text, '1', n, '', false, $3::timestamptz + n * interval '1 second'
    FROM generate_series(1, $2::int) AS n`, [userId, count, startTime]);
}

function requireNextCursor(feed: PublicSocial) {
  assert.equal(feed.hasNext, true);
  assert.ok(feed.nextCursor);
  return feed.nextCursor;
}

function useFeedApi(t: TestContext, pool: DatabasePool) {
  // 실제 GET 경로가 이 테스트의 PostgreSQL만 사용하도록 연결한다.
  const apiGlobals = globalThis as typeof globalThis & { moviemoPool?: DatabasePool };
  const previousPool = apiGlobals.moviemoPool;
  apiGlobals.moviemoPool = pool;
  t.after(() => {
    if (previousPool) apiGlobals.moviemoPool = previousPool;
    else delete apiGlobals.moviemoPool;
  });
  return (query: URLSearchParams, token?: string) => GET(new Request(`http://localhost/api/public/social?${query}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }));
}

test("비회원 통합검색은 전체 공개 프로필만 페이지별로 반환하고 공개 범위 변경과 운영 제한을 적용한다", async t => {
  const { database, pool } = await createFeedDatabase(t);
  useFeedApi(t, pool);
  await addProfile(database, "visible", "관객 A");
  await addProfile(database, "private", "관객 B");
  await addProfile(database, "friends", "관객 C");
  await addProfile(database, "restricted", "관객 D");
  await addTimedRecords(database, "visible", 1, "2026-01-01T00:00:00Z");
  await database.exec(`
    UPDATE moviemo.viewing_logs SET rating_tenths = 40, review = '기록';
    UPDATE moviemo.profiles SET share_ratings = false, share_reviews = true WHERE user_id = 'visible';
    UPDATE moviemo.profiles SET collection_visibility = 'private' WHERE user_id = 'private';
    UPDATE moviemo.profiles SET collection_visibility = 'friends' WHERE user_id = 'friends';
    INSERT INTO moviemo.contribution_restrictions VALUES (gen_random_uuid(), 'restricted', now() + interval '1 day');
  `);
  async function searchPage(page: number) {
    const response = await search(new Request(`http://localhost/api/search?category=user&q=관객&page=${page}`));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Vary"), "Authorization");
    const result: SearchResponse = await response.json();
    assert.ok(result.users && !result.users.error);
    return result.users;
  }

  const first = await searchPage(1);
  assert.deepEqual(first.items.map(profile => profile.id), ["visible"]);
  assert.equal(first.items[0].ratedCount, null);
  assert.equal(first.items[0].reviewCount, 1);
  assert.equal("friendCount" in first.items[0], false);
  assert.equal("friendship" in first.items[0], false);
  assert.equal(first.hasNext, false);
  await database.exec("UPDATE moviemo.profiles SET collection_visibility = 'private' WHERE user_id = 'visible'");
  assert.deepEqual((await searchPage(1)).items, []);

  for (let index = 10; index <= 20; index++) {
    await addProfile(database, `user-${index}`, `관객 ${index}`);
  }
  assert.equal((await searchPage(1)).hasNext, true);
  const last = await searchPage(2);
  assert.deepEqual(last.items.map(profile => profile.id), ["user-20"]);
  assert.equal(last.hasNext, false);
});

test("피드의 닉네임 필터는 인증이 필요하며 공개 기록과 개별 공개 프로필은 비회원도 읽을 수 있다", async t => {
  const { database, pool } = await createFeedDatabase(t);
  await addProfile(database, "author", "영화 모임");
  await addProfile(database, "other", "다른 관객");
  await addTimedRecords(database, "author", 11, "2026-01-01T00:00:00Z");
  const requestFeed = useFeedApi(t, pool);
  const connect = t.mock.method(pool, "connect");
  const previousEnv = process.env;
  process.env = {
    ...previousEnv,
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  t.after(() => { process.env = previousEnv; });
  t.mock.method(getSupabaseAuth(), "getUser", async (token: string) => ({
    data: { user: { id: "viewer", created_at: "2025-01-01T00:00:00Z", is_anonymous: token === "anonymous" } },
    error: null,
  }));

  const filters = new URLSearchParams({ q: "모임" });
  assert.equal((await requestFeed(filters)).status, 401);
  assert.equal((await requestFeed(new URLSearchParams({ q: "모임", profile: "author" }))).status, 401);
  assert.equal((await readSocial(new Request("http://localhost/api/social?tab=discover&q=author"))).status, 401);
  assert.equal(connect.mock.callCount(), 0);

  const publicFeed: PublicSocial = await (await requestFeed(new URLSearchParams({ q: "  " }))).json();
  assert.deepEqual(publicFeed.profiles, []);
  assert.equal(publicFeed.records[0].displayName, "영화 모임");
  const profileResponse = await requestFeed(new URLSearchParams({ profile: "author" }));
  const profileFeed: PublicSocial = await profileResponse.json();
  assert.deepEqual(profileFeed.profiles.map(profile => profile.id), ["author"]);

  const anonymous = await requestFeed(filters, "anonymous");
  assert.equal(anonymous.status, 200);
  const guestMatches: PublicSocial = await anonymous.json();
  assert.deepEqual(guestMatches.profiles.map(person => person.id), ["author"]);

  const response = await requestFeed(filters, "member");
  assert.equal(response.status, 200);
  const matches: PublicSocial = await response.json();
  assert.deepEqual(matches.profiles.map(person => person.id), ["author"]);
  const cursor = requireNextCursor(matches);
  filters.set("cursor", cursor);
  const beforeGuestRequests = connect.mock.callCount();
  assert.equal((await requestFeed(filters)).status, 401);
  assert.equal((await requestFeed(new URLSearchParams({ cursor }))).status, 400);
  assert.equal(connect.mock.callCount(), beforeGuestRequests);
  const nextPage: PublicSocial = await (await requestFeed(filters, "member")).json();
  assert.deepEqual(nextPage.records.map(record => record.id), ["1"]);

  const searchUrl = "http://localhost/api/search?category=user&q=모임";
  async function searchAsMember() {
    const response = await search(new Request(searchUrl, { headers: { Authorization: "Bearer member" } }));
    const result: SearchResponse = await response.json();
    assert.ok(result.users && !result.users.error);
    return result.users.items.map(profile => profile.id);
  }
  assert.deepEqual(await searchAsMember(), ["author"]);
  await database.exec("INSERT INTO moviemo.member_blocks (blocker_id, blocked_id) VALUES ('author', 'viewer')");
  assert.deepEqual(await searchAsMember(), []);
  const publicResults: SearchResponse = await (await search(new Request(searchUrl))).json();
  assert.deepEqual(publicResults.users?.items.map(profile => profile.id), ["author"]);
});

test("새 기록이 끼거나 경계 기록이 삭제되어도 다음 페이지는 작성 시각·회원·기록 ID 순서를 이어간다", async t => {
  const { database, readFeed } = await createFeedDatabase(t);
  await addProfile(database, "a", "가");
  await addProfile(database, "b", "나");
  await addTimedRecords(database, "a", 9, "2026-12-01T01:00:00Z");
  await database.exec(`INSERT INTO moviemo.viewing_logs (user_id, id, movie_id, position, review, spoiler, created_at)
    VALUES ('a', 'y', '1', 0, '', false, '2026-12-01T00:00:00.123456Z'),
           ('a', 'x', '1', 0, '', false, '2026-12-01T00:00:00.123456Z'),
           ('b', 'y', '1', 0, '', false, '2026-12-01T00:00:00.123456Z'),
           ('b', 'x', '1', 0, '', false, '2026-12-01T00:00:00.123456Z'),
           ('a', 'z', '1', 0, '', false, '2026-12-01T00:00:00.123455Z')`);

  const first = await readFeed({ q: "", page: 1 });
  const boundary = first.records.at(-1);
  assert.equal(first.records.length, 10);
  assert.equal(boundary?.id, "y");
  assert.equal(boundary?.userId, "a");
  assert.equal(boundary?.createdAt, "2026-12-01T00:00:00.123Z");
  const continuation = { q: "", page: 2, cursor: requireNextCursor(first) };
  await database.exec(`INSERT INTO moviemo.viewing_logs (user_id, id, movie_id, position, review, spoiler, created_at)
    VALUES ('a', 'new-head', '1', 0, '', false, '2026-12-02T00:00:00Z')`);

  const second = await readFeed(continuation);
  assert.deepEqual(second.records.map(record => [record.userId, record.id]), [
    ["a", "x"], ["b", "y"], ["b", "x"], ["a", "z"],
  ]);
  assert.equal(second.hasNext, false);
  assert.equal(second.nextCursor, null);
  await database.exec("DELETE FROM moviemo.viewing_logs WHERE user_id = 'a' AND id = 'y'");
  assert.deepEqual((await readFeed(continuation)).records, second.records);
});

test("닉네임 검색과 프로필 피드는 다음 페이지에서도 현재 공개 범위를 지킨다", async t => {
  const { database, readFeed } = await createFeedDatabase(t);
  await addProfile(database, "a", "영화 모임 가");
  await addProfile(database, "b", "영화 모임 나");
  await addProfile(database, "c", "개인 극장");
  await addTimedRecords(database, "a", 11, "2026-12-02T00:00:00Z");
  await addTimedRecords(database, "b", 1, "2026-12-01T00:00:00Z");
  await addTimedRecords(database, "c", 1, "2026-12-01T00:00:00Z");
  const search = { q: "모임", page: 1 };
  const profile = { q: "", profile: "a", page: 1 };
  const searchContinuation = { ...search, page: 2, cursor: requireNextCursor(await readFeed(search)) };
  const profileContinuation = { ...profile, page: 2, cursor: requireNextCursor(await readFeed(profile)) };
  assert.deepEqual((await readFeed(searchContinuation)).records.map(record => record.userId), ["a", "b"]);
  assert.deepEqual((await readFeed(profileContinuation)).records.map(record => record.userId), ["a"]);

  await database.exec("UPDATE moviemo.profiles SET collection_visibility = 'friends' WHERE user_id = 'b'");
  const filtered = await readFeed(searchContinuation);
  assert.deepEqual(filtered.records.map(record => record.userId), ["a"]);
  assert.deepEqual(filtered.profiles.map(person => person.id), ["a"]);
  await database.exec("UPDATE moviemo.profiles SET collection_visibility = 'private' WHERE user_id = 'a'");
  await assert.rejects(readFeed(profileContinuation), { status: 404, code: "PUBLIC_PROFILE_NOT_FOUND" });
  const empty = await readFeed(searchContinuation);
  assert.deepEqual(empty.records, []);
  assert.equal(empty.nextCursor, null);
  assert.equal(empty.hasNext, false);
});

test("정확히 열 편인 마지막 페이지에는 다음 커서가 없고, 예전 페이지 번호 링크도 1,001쪽까지 이어진다", async t => {
  const { database, pool, readFeed } = await createFeedDatabase(t);
  await addProfile(database, "viewer", "관객");
  await addTimedRecords(database, "viewer", 10_010, "2026-01-01T00:00:00Z");
  const first = await readFeed({ q: "", page: 1 });
  const legacySecond = await readFeed({ q: "", page: 2 });
  const second = await readFeed({ q: "", page: 2, cursor: requireNextCursor(first) });
  assert.deepEqual(second, legacySecond);
  assert.deepEqual(second.records.map(record => record.id), Array.from({ length: 10 }, (_, index) => String(10_000 - index)));
  const thousandth = await readFeed({ q: "", page: 1_000 });
  const requestFeed = useFeedApi(t, pool);
  const response = await requestFeed(new URLSearchParams({ page: "1001", cursor: requireNextCursor(thousandth) }));
  assert.equal(response.status, 200);
  const last: PublicSocial = await response.json();
  assert.equal(last.page, 1_001);
  assert.deepEqual(last.records.map(record => record.id), ["10", "9", "8", "7", "6", "5", "4", "3", "2", "1"]);
  assert.equal(last.hasNext, false);
  assert.equal(last.nextCursor, null);
});

test("공개 API는 커서만으로 다음 쪽을 열고 잘못된 커서·중복 입력·범위가 다른 요청은 DB 조회 전에 거절한다", async t => {
  const { database, pool } = await createFeedDatabase(t);
  await addProfile(database, "viewer", "영화 모임");
  await addTimedRecords(database, "viewer", 11, "2026-01-01T00:00:00Z");
  const requestFeed = useFeedApi(t, pool);
  const connect = t.mock.method(pool, "connect");
  const filters = { profile: "viewer" };
  const first = await requestFeed(new URLSearchParams(filters));
  assert.equal(first.status, 200);
  const cursor = requireNextCursor(await first.json());
  const query = new URLSearchParams({ ...filters, cursor });
  const second = await requestFeed(query);
  assert.equal(second.status, 200);
  const feed: PublicSocial = await second.json();
  assert.equal(feed.page, 2);
  assert.deepEqual(feed.records.map(record => record.id), ["1"]);
  const callCount = connect.mock.callCount();
  const invalidQueries = [
    new URLSearchParams({ ...filters, cursor: "malformed" }),
    new URLSearchParams({ ...filters, cursor: "" }),
    new URLSearchParams([...query, ["cursor", cursor]]),
    new URLSearchParams({ ...filters, cursor, page: "3" }),
    new URLSearchParams({ ...filters, cursor, profile: "someone-else" }),
    new URLSearchParams({ cursor }),
    new URLSearchParams({ page: "1001" }),
  ];
  for (const invalid of invalidQueries) {
    const response = await requestFeed(invalid);
    assert.equal(response.status, 400, invalid.toString());
  }
  assert.equal(connect.mock.callCount(), callCount);
});
