import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { DELETE as deleteTierList, GET as getTierList, PUT as updateTierList } from "../src/app/api/tier-lists/[id]/route";
import { GET as getMyTierLists, POST as createTierList } from "../src/app/api/tier-lists/route";
import { POST as createDefaultTierList } from "../src/app/api/tier-lists/default/route";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createArchiveRepository } from "../src/server/archive/repository";
import { createTierListRepository } from "../src/server/tier-lists/repository";
import { normalizeMovie } from "../src/lib/archive-movies";
import { movies } from "../src/data/movies";

const content = { title: "테스트 티어", visibility: "public" as const, ranks: [{ id: "s", name: "최고" }], items: [] };

test("티어표 API는 로그인 및 친구 관계에 따라 조회와 수정을 제한한다", async (context) => {
  const database = new PGlite();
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
  const publicList = await repository.create("owner", content);
  const friendsList = await repository.create("owner", { ...content, visibility: "friends" });
  const globalDatabase = globalThis as typeof globalThis & { moviemoPool?: unknown };
  const previousPool = globalDatabase.moviemoPool;
  globalDatabase.moviemoPool = pool;
  context.after(async () => { globalDatabase.moviemoPool = previousPool; await database.close(); });
  const request = () => new Request("https://scenelog.example/api/tier-lists");
  const forId = (id: string) => ({ params: Promise.resolve({ id }) });
  const summaryRequest = (headers?: HeadersInit) => new Request(
    "https://scenelog.example/api/tier-lists?summary=1",
    { headers },
  );

  const publicResponse = await getTierList(request(), forId(publicList.id));
  assert.equal(publicResponse.status, 200);
  assert.equal((await publicResponse.json()).title, content.title);
  assert.equal(publicResponse.headers.get("cache-control"), "private, no-store");
  assert.equal((await getTierList(request(), forId(friendsList.id))).status, 404);
  assert.equal((await getTierList(request(), forId("invalid"))).status, 404);
  const malformedAuthorization = new Request(request(), { headers: { authorization: "Bearer" } });
  assert.equal((await getTierList(malformedAuthorization, forId(publicList.id))).status, 401);
  assert.equal((await getMyTierLists(request())).status, 401);
  assert.equal((await getMyTierLists(summaryRequest())).status, 401);
  assert.equal((await createTierList(new Request(request(), { method: "POST" }))).status, 401);
  assert.equal((await createDefaultTierList(new Request(request(), { method: "POST" }))).status, 401);
  assert.equal((await updateTierList(new Request(request(), { method: "PUT" }), forId(publicList.id))).status, 401);

  // 인증 서버와 연결하지 않고 실제 API 인증 경로를 통과시킨다.
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.example.test";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  context.after(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalKey;
  });
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    assert.equal(url, "https://auth.example.test/auth/v1/user");
    const token = new Headers(options?.headers).get("authorization");
    if (token !== "Bearer owner-token" && token !== "Bearer friend-token" && token !== "Bearer stranger-token") {
      return Response.json({ code: "bad_jwt", message: "invalid token" }, { status: 401 });
    }
    const userId = token.slice("Bearer ".length).replace("-token", "");
    return Response.json({ id: userId, aud: "authenticated", role: "authenticated", created_at: "2026-12-01T00:00:00Z" });
  });
  const authenticatedRequest = (userId: string, method = "GET", body?: unknown) => new Request("https://scenelog.example/api/tier-lists", {
    method,
    headers: { authorization: `Bearer ${userId}-token`, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  await database.query("INSERT INTO moviemo.profiles(user_id, display_name) VALUES ('friend', '친구')");
  await database.query("INSERT INTO moviemo.friendships(requester_id, recipient_id, status) VALUES ('friend', 'owner', 'pending')");
  assert.equal((await getTierList(authenticatedRequest("friend"), forId(friendsList.id))).status, 404);
  await database.query("UPDATE moviemo.friendships SET status = 'accepted'");
  assert.equal((await getTierList(authenticatedRequest("friend"), forId(friendsList.id))).status, 200);
  assert.equal((await getTierList(authenticatedRequest("stranger"), forId(friendsList.id))).status, 404);
  assert.equal((await getTierList(authenticatedRequest("invalid"), forId(publicList.id))).status, 401);

  const createResponse = await createTierList(authenticatedRequest("owner", "POST", { ...content, visibility: "private" }));
  assert.equal(createResponse.status, 201);
  const createdList = await createResponse.json();
  const ownLists = await getMyTierLists(authenticatedRequest("owner"));
  assert.equal((await ownLists.json()).some((list: { id: string }) => list.id === createdList.id), true);
  assert.equal((await getTierList(authenticatedRequest("friend"), forId(createdList.id))).status, 404);
  const addedMovie = normalizeMovie(movies[0]);
  const updateBody = { content: { ...content, title: "변경한 티어", visibility: "friends", items: [{ movie: addedMovie, rankId: "s" }] }, revision: createdList.revision };
  assert.equal((await updateTierList(authenticatedRequest("friend", "PUT", updateBody), forId(createdList.id))).status, 409);
  const updateResponse = await updateTierList(authenticatedRequest("owner", "PUT", updateBody), forId(createdList.id));
  assert.equal(updateResponse.status, 200);
  const friendResponse = await getTierList(authenticatedRequest("friend"), forId(createdList.id));
  assert.equal(friendResponse.status, 200);
  const sharedList = await friendResponse.json();
  assert.equal(sharedList.items[0].movie.id, addedMovie.id);
  assert.equal(sharedList.items[0].rankId, "s");
  assert.equal((await deleteTierList(authenticatedRequest("owner", "DELETE", { revision: createdList.revision }), forId(createdList.id))).status, 409);
  assert.equal((await deleteTierList(authenticatedRequest("owner", "DELETE", { revision: createdList.revision + 1 }), forId(createdList.id))).status, 200);
  assert.equal((await getTierList(authenticatedRequest("owner"), forId(createdList.id))).status, 404);
  const defaultResponse = await createDefaultTierList(authenticatedRequest("owner", "POST", { ...content, visibility: "private" }));
  assert.equal(defaultResponse.status, 200);
  const defaultList = await defaultResponse.json();
  assert.equal(defaultList.isDefault, true);
  const retryResponse = await createDefaultTierList(authenticatedRequest("owner", "POST", { ...content, title: "다른 초기 제목" }));
  assert.equal((await retryResponse.json()).id, defaultList.id);
  assert.equal((await deleteTierList(authenticatedRequest("owner", "DELETE", { revision: defaultList.revision }), forId(defaultList.id))).status, 409);
  assert.equal((await getTierList(authenticatedRequest("friend"), forId(defaultList.id))).status, 404);

  const archive = createArchiveRepository(() => pool);
  await archive.writeLog("owner", {
    movie: addedMovie,
    log: {
      id: "newly-rated",
      movieId: addedMovie.id,
      rating: 5,
      watchedOn: "",
      review: "",
      themes: {},
      spoiler: false,
      createdAt: "2026-01-01T00:00:00Z",
    },
    revision: 0,
  });
  const ownerSummaryRequest = summaryRequest(authenticatedRequest("owner").headers);
  const summaryResponse = await getMyTierLists(ownerSummaryRequest);
  assert.equal(summaryResponse.status, 200);
  assert.equal(summaryResponse.headers.get("cache-control"), "private, no-store");
  const summaries = await summaryResponse.json();
  assert.deepEqual(new Set(summaries.map((list: { id: string }) => list.id)), new Set([
    publicList.id, friendsList.id, defaultList.id,
  ]));
  assert.deepEqual(summaries.find((list: { id: string }) => list.id === defaultList.id), {
    id: defaultList.id,
    isDefault: true,
    title: defaultList.title,
    visibility: "private",
    ranks: defaultList.ranks,
    revision: defaultList.revision,
    movieCount: 0,
  });
  assert.ok(summaries.every((list: object) => !("items" in list)));
  const friendSummaries = await getMyTierLists(summaryRequest(authenticatedRequest("friend").headers));
  assert.deepEqual(await friendSummaries.json(), []);

  const openedDefault = await getTierList(authenticatedRequest("owner"), forId(defaultList.id));
  assert.equal(openedDefault.status, 200);
  assert.equal((await openedDefault.json()).items[0].movie.id, addedMovie.id);
  const refreshedSummaries = await (await getMyTierLists(ownerSummaryRequest)).json();
  assert.equal(refreshedSummaries.find((list: { id: string }) => list.id === defaultList.id).movieCount, 1);
});
