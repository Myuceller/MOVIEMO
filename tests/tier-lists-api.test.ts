import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { GET as getTierList, PUT as updateTierList } from "../src/app/api/tier-lists/[id]/route";
import { GET as getMyTierLists, POST as createTierList } from "../src/app/api/tier-lists/route";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { createTierListRepository } from "../src/server/tier-lists/repository";

const content = { title: "테스트 티어", visibility: "public" as const, ranks: [{ id: "s", name: "최고" }], items: [] };

test("티어표 API는 전체 공개만 비로그인 조회를 허용하고 수정에는 인증을 요구한다", async (context) => {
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
  await applyMigrations(pool, await loadMigrations(resolve("db/migrations")));
  const repository = createTierListRepository(() => pool);
  const publicList = await repository.create("owner", content);
  const friendsList = await repository.create("owner", { ...content, visibility: "friends" });
  const globalDatabase = globalThis as typeof globalThis & { scenelogPool?: unknown };
  const previousPool = globalDatabase.scenelogPool;
  globalDatabase.scenelogPool = pool;
  context.after(async () => { globalDatabase.scenelogPool = previousPool; await database.close(); });
  const request = () => new Request("https://scenelog.example/api/tier-lists");
  const forId = (id: string) => ({ params: Promise.resolve({ id }) });

  const publicResponse = await getTierList(request(), forId(publicList.id));
  assert.equal(publicResponse.status, 200);
  assert.equal((await publicResponse.json()).title, content.title);
  assert.equal(publicResponse.headers.get("cache-control"), "private, no-store");
  assert.equal((await getTierList(request(), forId(friendsList.id))).status, 404);
  assert.equal((await getTierList(request(), forId("invalid"))).status, 404);
  const malformedAuthorization = new Request(request(), { headers: { authorization: "Bearer" } });
  assert.equal((await getTierList(malformedAuthorization, forId(publicList.id))).status, 401);
  assert.equal((await getMyTierLists(request())).status, 401);
  assert.equal((await createTierList(new Request(request(), { method: "POST" }))).status, 401);
  assert.equal((await updateTierList(new Request(request(), { method: "PUT" }), forId(publicList.id))).status, 401);
});
