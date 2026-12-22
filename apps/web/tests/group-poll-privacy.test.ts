import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { GET, POST } from "../src/app/api/groups/route";
import { movies } from "../src/data/movies";
import { normalizeMovie } from "../src/lib/archive-movies";
import { findLeadingCandidates, findPollWinner } from "../src/lib/group-poll";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { getSupabaseAuth } from "../src/server/supabase/auth";
import type { GroupDetail } from "../src/types/group";

const groupId = "10000000-0000-4000-8000-000000000001";
const groupUrl = "http://localhost/api/groups?id=" + groupId;

async function setupGroupApi(context: TestContext) {
  const database = new PGlite();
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
  const globals = globalThis as typeof globalThis & { moviemoPool?: DatabasePool };
  const previousPool = globals.moviemoPool;
  const previousEnv = process.env;
  globals.moviemoPool = pool;
  process.env = {
    ...previousEnv,
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  context.after(async () => {
    globals.moviemoPool = previousPool;
    process.env = previousEnv;
    await database.close();
  });
  context.mock.method(getSupabaseAuth(), "getUser", async (userId: string) => ({
    data: { user: { id: userId, created_at: "2025-01-01T00:00:00Z" } },
    error: null,
  }));
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  await database.exec(`
    INSERT INTO moviemo.profiles (user_id, display_name) VALUES
      ('owner', '방장'), ('voter', '참여자'), ('viewer', '관객');
    INSERT INTO moviemo.friend_groups (id, name, owner_id) VALUES ('${groupId}', '영화 모임', 'owner');
    INSERT INTO moviemo.group_members (group_id, user_id, status, invited_by)
      SELECT '${groupId}', user_id, 'member', 'owner' FROM moviemo.profiles;
  `);
  return database;
}

async function readGroup(userId: string): Promise<GroupDetail> {
  const response = await GET(new Request(groupUrl, {
    headers: { Authorization: "Bearer " + userId },
  }));
  assert.equal(response.status, 200);
  return response.json();
}

async function sendAction(userId: string, action: object, expectedStatus = 200) {
  const response = await POST(new Request(groupUrl, {
    method: "POST",
    headers: { Authorization: "Bearer " + userId, "Content-Type": "application/json" },
    body: JSON.stringify({ ...action, groupId }),
  }));
  const body: unknown = await response.json();
  assert.equal(response.status, expectedStatus, JSON.stringify(body));
  return body;
}

async function createPoll(isAnonymous?: boolean) {
  const created = await sendAction("owner", {
    action: "createPoll", title: "주말 영화", allowsMultiple: true, closesAt: null, isAnonymous,
  });
  assert.ok(created && typeof created === "object" && "id" in created && typeof created.id === "string");
  const pollId = created.id;
  for (const movie of movies.slice(0, 2)) {
    await sendAction("owner", { action: "addPollCandidate", pollId, movie: normalizeMovie(movie) });
  }

  async function readPoll(userId: string) {
    const poll = (await readGroup(userId)).polls.find((entry) => entry.id === pollId);
    assert.ok(poll);
    return poll;
  }
  const [first, second] = (await readPoll("owner")).candidates;
  const vote = (userId: string, candidateIds: string[]) =>
    sendAction(userId, { action: "savePollVotes", pollId, candidateIds });
  return { pollId, readPoll, first, second, vote };
}

test("익명 투표는 참여자와 방장에게도 후보별 투표자를 보내지 않고 득표수로 당선작을 정한다", async context => {
  await setupGroupApi(context);
  const { pollId, first, second, readPoll, vote } = await createPoll(true);
  await vote("voter", [first.id, second.id]);
  const before = await readPoll("owner");
  assert.equal(before.isAnonymous, true);
  assert.equal(before.voterCount, 1);
  assert.deepEqual(before.candidates.map(candidate => candidate.voteCount), [null, null]);
  assert.deepEqual(before.candidates.map(candidate => candidate.voterIds), [null, null]);

  await vote("owner", [second.id]);
  const voted = await readPoll("owner");
  assert.deepEqual(voted.candidates.map(candidate => candidate.isMyVote), [false, true]);
  assert.deepEqual(voted.candidates.map(candidate => candidate.voteCount), [1, 2]);
  assert.deepEqual(voted.candidates.map(candidate => candidate.voterIds), [null, null]);
  assert.deepEqual((await readPoll("voter")).candidates.map(candidate => candidate.isMyVote), [true, true]);
  await vote("owner", []);
  assert.deepEqual((await readPoll("owner")).candidates.map(candidate => candidate.voteCount), [null, null]);
  await vote("owner", [first.id]);
  await sendAction("owner", { action: "closePoll", pollId });

  for (const userId of ["owner", "voter", "viewer"]) {
    const closed = await readPoll(userId);
    assert.equal(closed.voterCount, 2);
    assert.deepEqual(closed.candidates.map(candidate => candidate.voteCount), [2, 1]);
    assert.deepEqual(closed.candidates.map(candidate => candidate.voterIds), [null, null]);
    assert.equal(findPollWinner(closed)?.id, first.id);
    // 후보를 올린 사람은 방장뿐이다. 다른 참여자의 식별자가 어떤 필드에도 섞이지 않는다.
    assert.ok(!JSON.stringify(closed).includes('"voter"'));
  }

  const markWatched = { action: "markPollWatched", pollId };
  await sendAction("owner", { ...markWatched, watcherIds: ["outsider"] }, 400);
  assert.equal((await readPoll("owner")).watchedAt, null);
  assert.deepEqual((await readGroup("owner")).shares, []);
  await sendAction("owner", { ...markWatched, watcherIds: ["owner", "viewer"] });
  const [watched] = (await readGroup("owner")).shares;
  assert.deepEqual(watched.watchers.map(watcher => watcher.id).sort(), ["owner", "viewer"]);
});

test("익명 동점 후보를 선택해도 기존 관람자 명단은 보존한다", async context => {
  await setupGroupApi(context);
  const movie = normalizeMovie(movies[0]);
  await sendAction("viewer", {
    action: "movie", movie, category: "watched", note: "", watcherIds: ["viewer"],
  });
  const { pollId, first, second, readPoll, vote } = await createPoll(true);
  await vote("voter", [first.id, second.id]);
  await sendAction("owner", { action: "closePoll", pollId });
  const closed = await readPoll("viewer");
  assert.equal(findPollWinner(closed), null);
  assert.equal(findLeadingCandidates(closed.candidates).length, 2);
  await sendAction("owner", { action: "decidePoll", pollId, candidateId: first.id });
  await sendAction("owner", { action: "markPollWatched", pollId, watcherIds: ["owner"] });
  const detail = await readGroup("owner");
  assert.equal(detail.shares.length, 1);
  assert.deepEqual(detail.shares[0].watchers.map(watcher => watcher.id), ["viewer"]);
  assert.equal(findPollWinner(detail.polls[0])?.id, first.id);
});

test("기본값은 공개 투표이며 구버전 DB 조회·저장으로도 익명 표를 공개할 수 없다", async context => {
  const database = await setupGroupApi(context);
  await sendAction("owner", {
    action: "createPoll", title: "잘못된 설정", allowsMultiple: false, closesAt: null, isAnonymous: "true",
  }, 400);
  const regular = await createPoll();
  const anonymous = await createPoll(true);
  assert.equal((await regular.readPoll("owner")).isAnonymous, false);
  await regular.vote("owner", [regular.first.id]);
  await anonymous.vote("voter", [anonymous.second.id]);

  const legacyInsert = `INSERT INTO moviemo.group_poll_votes(group_id, poll_id, candidate_id, user_id)
    VALUES ($1, $2, $3, 'viewer')`;
  await database.query(legacyInsert, [groupId, regular.pollId, regular.first.id]);
  await assert.rejects(database.query(legacyInsert, [groupId, anonymous.pollId, anonymous.first.id]), {
    code: "44000",
  });
  const legacyVotes = await database.query(
    "SELECT user_id FROM moviemo.group_poll_votes ORDER BY user_id",
  );
  assert.deepEqual(legacyVotes.rows, [{ user_id: "owner" }, { user_id: "viewer" }]);
  const publicResult = await regular.readPoll("owner");
  assert.deepEqual(publicResult.candidates[0].voterIds, ["owner", "viewer"]);
  assert.equal(publicResult.candidates[0].voteCount, 2);
  await database.query("DELETE FROM moviemo.group_poll_votes WHERE poll_id = $1", [anonymous.pollId]);
  assert.equal((await anonymous.readPoll("voter")).voterCount, 1);
});
