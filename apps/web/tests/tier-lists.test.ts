import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createTierListRepository } from "../src/server/tier-lists/repository";
import { createArchiveRepository } from "../src/server/archive/repository";
import { tierListContentSchema } from "../src/server/tier-lists/schema";
import { ApiError } from "../src/server/http/errors";
import { normalizeMovie } from "../src/lib/archive-movies";
import { moveTierMovie } from "../src/lib/tier-board-order";
import { movies } from "../src/data/movies";
import { defaultTierListRanks, type TierListContent } from "../src/types/tier-list";

const content: TierListContent = {
  title: "2026 한국영화",
  visibility: "private",
  ranks: [{ id: "favorite", name: "최고" }, { id: "good", name: "좋아요" }],
  items: [{ movie: normalizeMovie(movies[0]), rankId: "favorite" }],
};
const denied = (error: unknown) => error instanceof ApiError && [404, 409].includes(error.status);

test("new tier lists start with S through F and distinct rank identifiers", () => {
  assert.deepEqual(defaultTierListRanks.map((rank) => rank.name), ["S", "A", "B", "C", "D", "E", "F"]);
  assert.equal(new Set(defaultTierListRanks.map((rank) => rank.id)).size, 7);
});

test("tier list validation rejects duplicate movies, invalid ranks and blank names", () => {
  assert.equal(tierListContentSchema.safeParse(content).success, true);
  assert.equal(tierListContentSchema.safeParse({ ...content, ranks: [{ id: "a", name: " " }] }).success, false);
  assert.equal(tierListContentSchema.safeParse({ ...content, items: [...content.items, ...content.items] }).success, false);
  assert.equal(tierListContentSchema.safeParse({ ...content, items: [{ ...content.items[0], rankId: "missing" }] }).success, false);
});

test("tier lists persist independently and enforce sharing and revision permissions", async (context) => {
  const engine = new PGlite();
  context.after(() => engine.close());
  const pool: DatabasePool = { async connect() { return { async query<T>(sql: string, values?: unknown[]) { if (values) return engine.query<T>(sql, values); const results = await engine.exec(sql); return { rows: (results.at(-1)?.rows ?? []) as T[] }; }, release() {} }; } };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  const repository = createTierListRepository(() => pool);
  let first = await repository.create("owner", content);
  assert.equal(first.isDefault, false);
  const second = await repository.create("owner", { ...content, title: "2026 외국영화", items: [{ ...content.items[0], rankId: "good" }] });
  assert.equal((await repository.mine("owner")).length, 2);
  assert.equal((await repository.read(first.id, "owner")).items[0].rankId, "favorite");
  assert.equal((await repository.read(second.id, "owner")).items[0].rankId, "good");
  await assert.rejects(repository.read(first.id, null), denied);
  await assert.rejects(repository.update("other", first.id, content, first.revision), denied);
  await engine.query("INSERT INTO scenelog.profiles(user_id, display_name) VALUES ('friend', '친구')");
  await engine.query("INSERT INTO scenelog.friendships(requester_id, recipient_id, status) VALUES ('friend', 'owner', 'pending')");
  first = await repository.update("owner", first.id, { ...content, visibility: "friends" }, first.revision);
  await assert.rejects(repository.read(first.id, "friend"), denied);
  await engine.query("UPDATE scenelog.friendships SET status='accepted'");
  assert.equal((await repository.read(first.id, "friend")).title, content.title);
  await assert.rejects(repository.read(first.id, null), denied);
  first = await repository.update("owner", first.id, { ...content, visibility: "public", ranks: [{ id: "good", name: "다시 볼 영화" }], items: [{ ...content.items[0], rankId: null }] }, first.revision);
  assert.equal((await repository.read(first.id, null)).ranks[0].name, "다시 볼 영화");
  assert.equal((await repository.read(first.id, null)).items[0].rankId, null);
  await assert.rejects(repository.update("owner", first.id, content, 0), denied);
  await repository.remove("owner", first.id, first.revision);
  await assert.rejects(repository.read(first.id, "owner"), denied);
  assert.equal((await repository.read(second.id, "owner")).id, second.id);
});

test("드래그한 순서와 다른 티어로 옮긴 위치는 저장 및 공유 조회 후에도 유지된다", async (context) => {
  const database = new PGlite();
  context.after(() => database.close());
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return database.query<T>(sql, values);
          const results = await database.exec(sql);
          return { rows: (results.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  const repository = createTierListRepository(() => pool);
  const movie = normalizeMovie(movies[0]);
  const listContent: TierListContent = {
    title: "공유할 티어표",
    visibility: "public",
    ranks: [{ id: "S", name: "인생 영화" }, { id: "A", name: "다시 볼 영화" }],
    items: ["a", "b", "c", "d"].map((id) => ({ movie: { ...movie, id }, rankId: id === "d" ? "A" : "S" })),
  };
  const created = await repository.create("owner", listContent);
  const reorderedItems = moveTierMovie(created.items, "a", "S", 2);
  const movedItems = moveTierMovie(reorderedItems, "c", "A", 0);
  await repository.update("owner", created.id, { ...listContent, items: movedItems }, created.revision);

  const sharedList = await repository.read(created.id, null);
  assert.deepEqual(sharedList.ranks.map((rank) => rank.name), ["인생 영화", "다시 볼 영화"]);
  assert.deepEqual(sharedList.items.filter((item) => item.rankId === "S").map((item) => item.movie.id), ["b", "a"]);
  assert.deepEqual(sharedList.items.filter((item) => item.rankId === "A").map((item) => item.movie.id), ["c", "d"]);
});

test("기본 티어표는 계정당 하나만 만들고 기존 편집 내용은 덮어쓰거나 삭제하지 않는다", async (context) => {
  const engine = new PGlite();
  context.after(() => engine.close());
  const pool: DatabasePool = { async connect() { return { async query<T>(sql: string, values?: unknown[]) { if (values) return engine.query<T>(sql, values); const results = await engine.exec(sql); return { rows: (results.at(-1)?.rows ?? []) as T[] }; }, release() {} }; } };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  const repository = createTierListRepository(() => pool);
  const initial = await repository.createDefault("owner", content);
  assert.equal(initial.isDefault, true);
  const edited = await repository.update("owner", initial.id, { ...content, title: "수정한 기본 표" }, initial.revision);
  const retried = await repository.createDefault("owner", { ...content, title: "초기화하면 안 됨" });
  assert.equal(retried.id, initial.id);
  assert.equal(retried.title, "수정한 기본 표");
  assert.equal(retried.revision, edited.revision);
  await assert.rejects(repository.remove("owner", initial.id, edited.revision), denied);
  assert.equal((await repository.read(initial.id, "owner")).title, "수정한 기본 표");
  const otherDefault = await repository.createDefault("other", content);
  assert.notEqual(otherDefault.id, initial.id);
  const ordinary = await repository.create("owner", content);
  assert.equal(ordinary.isDefault, false);
  await repository.remove("owner", ordinary.id, ordinary.revision);
  await assert.rejects(
    engine.query("INSERT INTO scenelog.tier_lists (id,owner_id,is_default,title,visibility,ranks,items) VALUES ('d4c14734-8a81-4083-952a-928d49f43544','owner',true,'중복','private','[]','[]')"),
  );
});

test("기본 표는 최신 유효 기록을 병합하고 수동 배치와 삭제를 보존한다", async (context) => {
  const engine = new PGlite();
  context.after(() => engine.close());
  const queries: string[] = [];
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          queries.push(sql);
          if (values) return engine.query<T>(sql, values);
          const results = await engine.exec(sql);
          return { rows: (results.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  const lists = createTierListRepository(() => pool);
  const archive = createArchiveRepository(() => pool);
  const film = (id: string) => ({ ...normalizeMovie(movies[0]), id, title: id });
  const saveRecord = (userId: string, movieId: string, id: string, rating: number | null, createdAt: string, revision: number) =>
    archive.writeLog(userId, {
      movie: film(movieId),
      log: { id, movieId, rating, watchedOn: "", review: "", themes: {}, spoiler: false, createdAt },
      revision,
    });

  await saveRecord("owner", "first", "first-log", 4.5, "2026-01-01T00:00:00Z", 0);
  await saveRecord("owner", "removed", "removed-log", 2, "2026-01-02T00:00:00Z", 1);
  await saveRecord("owner", "unrated", "old-rating", 5, "2026-01-03T00:00:00Z", 2);
  await saveRecord("owner", "unrated", "latest-unrated", null, "2026-01-04T00:00:00Z", 3);
  await saveRecord("stranger", "stranger-film", "stranger-log", 5, "2026-01-01T00:00:00Z", 0);
  const seed = { title: "내 별점 티어표", visibility: "public" as const, ranks: [{ id: "S", name: "최고" }, { id: "F", name: "아쉬움" }], items: [] };
  const initial = await lists.createDefault("owner", seed);
  assert.deepEqual(initial.items.map((item) => [item.movie.id, item.rankId]), [["first", "S"], ["removed", null]]);
  assert.equal(initial.revision, 1);
  queries.length = 0;
  assert.deepEqual(await lists.read(initial.id, "owner"), initial);
  assert.equal(queries.length, 1, "an older rating with an unrated latest log must not start a sync");
  assert.doesNotMatch(queries[0], /FOR UPDATE/i);
  const withManualMovie = await lists.update("owner", initial.id, {
    ...seed, items: [{ ...initial.items[0], rankId: "F" }, { movie: film("manual"), rankId: null }],
  }, initial.revision);
  const edited = await lists.update("owner", initial.id, {
    ...seed, items: [withManualMovie.items[0]],
  }, withManualMovie.revision);

  await saveRecord("owner", "first", "new-rating", 0, "2026-01-05T00:00:00Z", 4);
  await saveRecord("owner", "new-film", "new-log", 1, "2026-01-06T00:00:00Z", 5);
  // A manually added and removed film must not reappear when rated later.
  await saveRecord("owner", "manual", "manual-log", 5, "2026-01-07T00:00:00Z", 6);
  const publicView = await lists.read(initial.id, null);
  assert.deepEqual(publicView.items.map((item) => [item.movie.id, item.rankId]), [["first", "F"], ["new-film", null]]);
  assert.equal(publicView.revision, edited.revision + 1);
  queries.length = 0;
  assert.deepEqual(await lists.read(initial.id, "owner"), publicView);
  assert.equal(queries.length, 1, "a later rating for a removed film must not start another sync");
  await assert.rejects(lists.update("owner", initial.id, seed, edited.revision), denied);
  assert.equal((await lists.mine("owner"))[0].revision, publicView.revision);
});
