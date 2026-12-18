import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { User } from "@supabase/supabase-js";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { createArchiveMergeHandler } from "../src/server/archive/merge-handler";
import { createArchiveMerger } from "../src/server/archive/merge-repository";
import { createArchiveRepository } from "../src/server/archive/repository";
import { createAuthenticator } from "../src/server/auth/authenticate";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { ApiError } from "../src/server/http/errors";
import { emptyArchive, type ArchiveWrite } from "../src/types/archive";

const transfer = { anonymousUserId: "guest", accountUserId: "member" };
const movie = normalizeMovie(movies[0]);
const extraMovie = normalizeMovie(movies[1]);

function initialArchive(review: string): ArchiveWrite {
  return {
    revision: 0,
    archive: {
      catalog: [movie],
      watchlist: [movie.id],
      logs: [{
        id: "log-1", movieId: movie.id, rating: 0, review, watchedOn: "2026-11-01",
        themes: { story: 3.1 }, spoiler: false, createdAt: "2026-11-02T00:00:00.000Z",
      }],
    },
  };
}

async function prepareDatabase(t: TestContext) {
  const db = new PGlite();
  t.after(() => db.close());
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return db.query<T>(sql, values);
          const statements = await db.exec(sql);
          return { rows: (statements.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  return { db, repository: createArchiveRepository(() => pool), merge: createArchiveMerger(() => pool) };
}

function mergeRequest(accountToken: string, guestToken: string) {
  return new Request("https://scenelog.test/api/archive/merge?accountUserId=other", {
    method: "POST",
    headers: { authorization: accountToken, "X-Anonymous-Authorization": guestToken },
    body: JSON.stringify({ anonymousUserId: "victim", accountUserId: "other" }),
  });
}

async function authenticate(request: Request) {
  switch (request.headers.get("authorization")) {
    case "Bearer account": return { id: "member", is_anonymous: false };
    case "Bearer guest": return { id: "guest", is_anonymous: true };
    case "Bearer upgraded": return { id: "guest", is_anonymous: false };
    case "Bearer unknown": return { id: "unknown" };
    default: throw new ApiError(401, "INVALID_SESSION", "로그인이 필요합니다.");
  }
}

function verifiedUser(isAnonymous: boolean): User {
  return {
    id: isAnonymous ? "guest" : "member",
    is_anonymous: isAnonymous,
    aud: "authenticated",
    created_at: "2026-11-01T00:00:00.000Z",
    app_metadata: {},
    // 사용자 입력값이 서버에서 확인한 계정 상태와 반대인 경우를 재현한다.
    user_metadata: { is_anonymous: !isAnonymous, id: "other", role: "member" },
  };
}

test("사용자 메타데이터가 회원을 주장해도 익명 세션은 개인 기록 인증만 통과한다", async () => {
  const guest = verifiedUser(true);
  const tokens: (string | undefined)[] = [];
  const getAuth = () => ({
    async getUser(token?: string) {
      tokens.push(token);
      return { data: { user: guest }, error: null };
    },
  });
  const authenticateMember = createAuthenticator(getAuth);
  const authenticateArchive = createAuthenticator(getAuth, { allowAnonymous: true });
  const request = new Request("https://scenelog.test/api/archive?userId=other", {
    headers: { authorization: "Bearer guest-token" },
  });
  await assert.rejects(authenticateMember(request), { status: 403, code: "ACCOUNT_LINK_REQUIRED" });
  const owner = await authenticateArchive(request);
  assert.equal(owner.id, "guest");
  assert.equal(owner.is_anonymous, true);
  assert.deepEqual(tokens, ["guest-token", "guest-token"]);
});

test("회원이 사용자 메타데이터에 익명 표시를 설정해도 다른 회원에게 기록을 이전할 수 없다", async () => {
  const account = verifiedUser(false);
  const otherMember = { ...account, id: "other-member" };
  const getAuth = () => ({
    async getUser(token?: string) {
      const user = token === "other-member" ? otherMember : account;
      return { data: { user }, error: null };
    },
  });
  const authenticateMember = createAuthenticator(getAuth);
  const authenticateArchive = createAuthenticator(getAuth, { allowAnonymous: true });
  const request = mergeRequest("Bearer account", "Bearer other-member");
  assert.equal((await authenticateMember(request)).id, "member");
  const handler = createArchiveMergeHandler({
    authenticate: authenticateMember,
    authenticateArchive,
    async mergeAnonymousArchive() { assert.fail("회원 기록은 이전할 수 없음"); },
  });
  const response = await handler(request);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "INVALID_MERGE_ACCOUNTS");
});

test("검증된 두 세션의 ID만 사용하고 어느 한쪽이라도 잘못되면 DB에 접근하지 않는다", async () => {
  const calls: typeof transfer[] = [];
  const handler = createArchiveMergeHandler({
    authenticate, authenticateArchive: authenticate,
    async mergeAnonymousArchive(accounts) { calls.push(accounts); },
  });
  for (const [account, guest, status] of [
    ["", "Bearer guest", 401],
    ["Bearer account", "", 401],
    ["Bearer account", "Bearer account", 403],
    ["Bearer guest", "Bearer account", 403],
    ["Bearer upgraded", "Bearer guest", 403],
    ["Bearer unknown", "Bearer guest", 403],
    ["Bearer account", "Bearer unknown", 403],
  ] as const) {
    const failed = await handler(mergeRequest(account, guest));
    assert.equal(failed.status, status);
    assert.equal(failed.headers.get("cache-control"), "no-store");
    assert.doesNotMatch(await failed.text(), /Bearer/);
  }
  assert.deepEqual(calls, []);
  const response = await handler(mergeRequest("Bearer account", "Bearer guest"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { merged: true });
  assert.deepEqual(calls, [transfer]);
});

test("영화·찜은 중복 없이 합치고 같은 ID의 감상과 재관람을 모두 보존하며 비공개 설정은 유지한다", async t => {
  const { db, repository, merge } = await prepareDatabase(t);
  await db.exec("INSERT INTO scenelog.profiles (user_id, display_name) VALUES ('member', '기록자')");
  const member = await repository.write("member", initialArchive("기존 감상"));
  const guest = initialArchive("기기에서 쓴 감상");
  guest.archive.catalog = [{ ...movie, title: "새 제목" }, extraMovie];
  guest.archive.watchlist.push(extraMovie.id);
  guest.archive.logs.push({
    ...guest.archive.logs[0], id: "log-2", review: "재관람", rating: null,
    spoiler: true, tier: "F", createdAt: "2026-12-01T00:00:00.000Z",
  });
  await repository.write("guest", guest);
  await merge(transfer);
  const merged = await repository.read("member");
  assert.equal(merged.revision, 2);
  assert.deepEqual(merged.archive.catalog, [movie, extraMovie]);
  assert.deepEqual(merged.archive.watchlist, [movie.id, extraMovie.id]);
  const newId = merged.archive.logs[1].id;
  assert.notEqual(newId, "log-1");
  assert.deepEqual(merged.archive.logs, [
    ...member.archive.logs, { ...guest.archive.logs[0], id: newId }, guest.archive.logs[1],
  ]);
  const profiles = await db.query("SELECT user_id, collection_visibility FROM scenelog.profiles");
  assert.deepEqual(profiles.rows, [{ user_id: "member", collection_visibility: "private" }]);
  assert.deepEqual(await repository.read("guest"), { archive: emptyArchive(), revision: 2 });

  await merge(transfer);
  await assert.rejects(merge({ ...transfer, accountUserId: "other" }), { code: "ARCHIVE_ALREADY_MERGED" });
  await assert.rejects(repository.write("member", member), { code: "ARCHIVE_CONFLICT" });
  await assert.rejects(repository.write("guest", guest), { code: "ARCHIVE_ALREADY_MERGED" });
  await assert.rejects(repository.writeLog("guest", {
    movie, log: guest.archive.logs[0], revision: 2,
  }), { code: "ARCHIVE_ALREADY_MERGED" });
  await assert.rejects(repository.writeWatchlist("guest", {
    saved: true, movie, revision: 2,
  }), { code: "ARCHIVE_ALREADY_MERGED" });
  assert.deepEqual(await repository.read("member"), merged);
  assert.deepEqual(await repository.read("other"), { archive: emptyArchive(), revision: 0 });
});

test("이전 마지막 단계에서 실패하면 두 보관함의 원본과 revision을 복구하고 다시 이전할 수 있다", async t => {
  const { db, repository, merge } = await prepareDatabase(t);
  const guest = await repository.write("guest", initialArchive("원본"));
  const member = await repository.write("member", initialArchive("기존"));
  await db.exec(`ALTER TABLE scenelog.archive_owners ADD CONSTRAINT fail_transfer CHECK (merged_into_user_id IS NULL)`);
  await assert.rejects(merge(transfer), { code: "ARCHIVE_MERGE_UNAVAILABLE" });
  assert.deepEqual(await repository.read("guest"), guest);
  assert.deepEqual(await repository.read("member"), member);
  await db.exec("ALTER TABLE scenelog.archive_owners DROP CONSTRAINT fail_transfer");
  await merge(transfer);
  assert.equal((await repository.read("member")).archive.logs.length, 2);
});

test("첫 로그인과 빈 익명 보관함의 재시도는 기존 기록을 다시 복사하지 않는다", async t => {
  const { repository, merge } = await prepareDatabase(t);
  const guest = await repository.write("guest", initialArchive("기기 기록"));
  await merge(transfer);
  assert.deepEqual(await repository.read("member"), guest);
  await merge({ ...transfer, anonymousUserId: "empty" });
  await merge({ ...transfer, anonymousUserId: "empty" });
  assert.deepEqual(await repository.read("member"), guest);
});
