import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { deleteAccountData } from "../src/server/account-cleanup/database";
import { createArchiveRepository } from "../src/server/archive/repository";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createPublicReader } from "../src/server/social/public-repository";
import { saveSocialProfile } from "../src/server/social/repository";
import type { PersonalArchive, RecordWrite } from "../src/types/archive";

async function createStatsDatabase(t: TestContext) {
  const database = new PGlite();
  t.after(() => database.close());
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return database.query<T>(sql, values);
          const statements = await database.exec(sql);
          return { rows: (statements.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  // 프로필 설정 화면의 저장 함수도 같은 테스트 DB를 사용한다.
  const globals = globalThis as typeof globalThis & { moviemoPool?: DatabasePool };
  const previousPool = globals.moviemoPool;
  globals.moviemoPool = pool;
  t.after(() => {
    if (previousPool) globals.moviemoPool = previousPool;
    else delete globals.moviemoPool;
  });
  const archive = createArchiveRepository(() => pool);
  const readFeed = createPublicReader(() => pool);
  return { database, pool, archive, readFeed };
}

const movie = normalizeMovie(movies[0]);
type ViewingLog = RecordWrite["log"];

function viewingLog(id: string, rating: number | null, review: string): ViewingLog {
  return {
    id, movieId: movie.id, rating, review, watchedOn: "", themes: {}, spoiler: false,
    createdAt: "2026-12-01T12:00:00.000Z",
  };
}

function archiveWithLogs(logs: ViewingLog[]): PersonalArchive {
  return { catalog: [movie], logs, watchlist: [] };
}

test("평가 편수는 영화별 최근 별점으로, 리뷰 수는 재관람을 포함한 감상 각각으로 계산한다", async t => {
  const { archive, readFeed } = await createStatsDatabase(t);
  const userId = "rewatcher";
  await saveSocialProfile(userId, { displayName: "재관람 관객", collectionVisibility: "public" });
  async function checkCounts(ratedCount: number, reviewCount: number) {
    const { profiles } = await readFeed({ q: "", profile: userId });
    assert.deepEqual(profiles, [{ id: userId, displayName: "재관람 관객", ratedCount, reviewCount }]);
  }
  await checkCounts(0, 0);

  // 같은 시각이면 아카이브에서 뒤에 저장한 관람이 최신이다. ID 사전순은 반대로 둔다.
  const original = viewingLog("z-original", 4.5, "첫 감상");
  const rewatch = viewingLog("a-rewatch", null, "다시 본 감상");
  const initial = await archive.write(userId, { revision: 0, archive: archiveWithLogs([original, rewatch]) });
  await checkCounts(0, 2);

  const zeroRating = { ...rewatch, rating: 0, review: "   " };
  const edited = await archive.writeLog(userId, { revision: initial.revision, movie, log: zeroRating });
  await checkCounts(1, 1);
  await assert.rejects(archive.writeLog(userId, { revision: initial.revision, movie, log: rewatch }), { code: "ARCHIVE_CONFLICT" });
  await checkCounts(1, 1);
  const cleared = await archive.writeLog(userId, { revision: edited.revision, movie, log: rewatch });
  await checkCounts(0, 2);

  const earlierViewing = { ...rewatch, createdAt: "2026-11-30T12:00:00.000Z" };
  const reordered = await archive.writeLog(userId, { revision: cleared.revision, movie, log: earlierViewing });
  await checkCounts(1, 2);
  const removed = await archive.write(userId, { revision: reordered.revision, archive: archiveWithLogs([original]) });
  await checkCounts(1, 1);
  const otherMovie = normalizeMovie(movies[1]);
  const otherLog = { ...viewingLog("other-movie", 3, "다른 영화 감상"), movieId: otherMovie.id };
  const added = await archive.writeLog(userId, { revision: removed.revision, movie: otherMovie, log: otherLog });
  await checkCounts(2, 2);
  await archive.write(userId, { revision: added.revision, archive: archiveWithLogs([]) });
  await checkCounts(0, 0);
});

test("닉네임과 공개 설정을 반영하고 탈퇴 후 같은 ID로 재가입해도 이전 통계를 보여주지 않는다", async t => {
  const { archive, database, pool, readFeed } = await createStatsDatabase(t);
  await database.exec("CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, deleted_at timestamptz)");
  const userId = "60000000-0000-4000-8000-000000000001";
  const publicProfile = () => readFeed({ q: "", profile: userId });
  const notFound = { status: 404, code: "PUBLIC_PROFILE_NOT_FOUND" };

  await archive.write(userId, { revision: 0, archive: archiveWithLogs([viewingLog("old", 5, "첫 계정 감상")]) });
  assert.deepEqual((await readFeed({ q: "" })).profiles, []);
  await assert.rejects(publicProfile(), notFound);
  await saveSocialProfile(userId, { displayName: "OldName", collectionVisibility: "public" });
  assert.deepEqual((await readFeed({ q: "oldname" })).profiles, [
    { id: userId, displayName: "OldName", ratedCount: 1, reviewCount: 1 },
  ]);
  await saveSocialProfile(userId, { displayName: "NewName", collectionVisibility: "friends" });
  await assert.rejects(publicProfile(), notFound);
  const friendsOnly = await readFeed({ q: "NewName" });
  assert.deepEqual(friendsOnly.profiles, []);
  assert.deepEqual(friendsOnly.records, []);

  await saveSocialProfile(userId, { displayName: "NewName", collectionVisibility: "public" });
  assert.deepEqual((await readFeed({ q: "oldname" })).profiles, []);
  assert.deepEqual((await publicProfile()).profiles, [
    { id: userId, displayName: "NewName", ratedCount: 1, reviewCount: 1 },
  ]);
  // 같은 ID·revision이 재생성되는 경우 두 소유자 행의 저장 시각만 1마이크로초 차이 나게 한다.
  const setOwnerTimestamp = (timestamp: string) => database.query(
    "UPDATE moviemo.archive_owners SET updated_at = $2 WHERE user_id = $1", [userId, timestamp],
  );
  await setOwnerTimestamp("2026-12-01T00:00:00.123456Z");
  assert.equal((await readFeed({ q: "NewName" })).profiles[0].ratedCount, 1);
  await deleteAccountData(pool, userId);
  await assert.rejects(publicProfile(), notFound);
  await saveSocialProfile(userId, { displayName: "NewName", collectionVisibility: "private" });
  await archive.write(userId, { revision: 0, archive: archiveWithLogs([viewingLog("new", null, "")]) });
  await setOwnerTimestamp("2026-12-01T00:00:00.123457Z");
  await assert.rejects(publicProfile(), notFound);
  await saveSocialProfile(userId, { displayName: "NewName", collectionVisibility: "public" });
  const rejoined = await publicProfile();
  assert.deepEqual(rejoined.profiles, [
    { id: userId, displayName: "NewName", ratedCount: 0, reviewCount: 0 },
  ]);
  assert.deepEqual(rejoined.records.map(record => record.id), ["new"]);
  assert.deepEqual((await readFeed({ q: "NewName" })).profiles, rejoined.profiles);
});

test("다음 쪽에서도 공개 프로필 열 명의 최신 통계를 제공하고 나머지 공개 회원의 기록도 표시한다", async t => {
  const { archive, readFeed } = await createStatsDatabase(t);
  const userIds = Array.from({ length: 12 }, (_, index) => "member-" + String(index).padStart(2, "0"));
  for (const userId of userIds) await saveSocialProfile(userId, { displayName: userId, collectionVisibility: "public" });
  const userId = userIds[0];
  const logs = Array.from({ length: 11 }, (_, index) => ({
    ...viewingLog("log-" + index, index === 10 ? 5 : null, index === 0 ? "첫 감상" : ""),
    createdAt: new Date(Date.UTC(2026, 11, 2, 0, index)).toISOString(),
  }));
  const firstSave = await archive.write(userId, { revision: 0, archive: archiveWithLogs(logs) });
  const lastUser = userIds.at(-1)!;
  await archive.write(lastUser, { revision: 0, archive: archiveWithLogs([viewingLog("outside-list", 1, "")]) });

  const first = await readFeed({ q: "member", page: 1 });
  assert.deepEqual(first.profiles.map(profile => profile.id), userIds.slice(0, 10));
  assert.deepEqual(first.profiles[0], { id: userId, displayName: userId, ratedCount: 1, reviewCount: 1 });
  assert.ok(first.nextCursor);
  const latest = logs[logs.length - 1];
  await archive.writeLog(userId, { revision: firstSave.revision, movie, log: { ...latest, rating: null, review: "수정한 감상" } });
  const second = await readFeed({ q: "member", page: 2, cursor: first.nextCursor });
  assert.deepEqual(second.profiles.map(profile => profile.id), userIds.slice(0, 10));
  assert.deepEqual(second.profiles[0], { id: userId, displayName: userId, ratedCount: 0, reviewCount: 2 });
  assert.deepEqual(second.records.map(record => record.id), ["log-0", "outside-list"]);
  assert.deepEqual((await readFeed({ q: "", profile: lastUser })).profiles, [
    { id: lastUser, displayName: lastUser, ratedCount: 1, reviewCount: 0 },
  ]);
});

test("DB 풀이 바뀌면 회원 ID와 아카이브 버전이 같아도 각 DB의 통계를 읽는다", async t => {
  const userId = "same-id";
  let activePool: DatabasePool;
  const readFeed = createPublicReader(() => activePool);
  const fixtures = [
    { label: "첫 DB에서 통계를 읽는다", log: viewingLog("rated", 4, "감상"), ratedCount: 1, reviewCount: 1 },
    { label: "다른 DB에는 별점과 감상이 없다", log: viewingLog("empty", null, ""), ratedCount: 0, reviewCount: 0 },
  ];
  for (const fixture of fixtures) {
    await t.test(fixture.label, async subtest => {
      const { database, pool, archive } = await createStatsDatabase(subtest);
      activePool = pool;
      await saveSocialProfile(userId, { displayName: "관객", collectionVisibility: "public" });
      await archive.write(userId, { revision: 0, archive: archiveWithLogs([fixture.log]) });
      await database.query("UPDATE moviemo.archive_owners SET updated_at = '2026-12-01T00:00:00.123456Z' WHERE user_id = $1", [userId]);
      const { profiles } = await readFeed({ q: "", profile: userId });
      assert.deepEqual(profiles, [{ id: userId, displayName: "관객", ratedCount: fixture.ratedCount, reviewCount: fixture.reviewCount }]);
    });
  }
});
