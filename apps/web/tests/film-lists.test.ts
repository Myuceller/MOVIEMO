import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { GET as readListIndex } from '../src/app/api/lists/route';
import { GET as readListPosters } from '../src/app/api/lists/[id]/posters/route';
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from '../src/server/db/migrate';
import type { DatabasePool } from '../src/server/db/pool';
import { createListRepository } from '../src/server/film-lists/repository';
import { filmListContentSchema, filmListPosterPageSchema } from '../src/server/film-lists/schema';
import { ApiError } from '../src/server/http/errors';
import { normalizeMovie } from '../src/lib/archive-movies';
import { movies } from '../src/data/movies';
import type { FilmListContent } from '../src/types/film-list';
const content: FilmListContent={title:'감성 충만',description:'추천 영화',visibility:'private',items:[{movie:normalizeMovie(movies[0]),note:'추천 이유'}]};
const denied=(e:unknown)=>e instanceof ApiError&&[404,409].includes(e.status);
test('list validation rejects duplicate films and blank titles without a movie-count limit',()=>{
  assert.equal(filmListContentSchema.safeParse(content).success,true);
  assert.equal(filmListContentSchema.safeParse({...content,title:'  '}).success,false);
  assert.equal(filmListContentSchema.safeParse({...content,items:[...content.items,...content.items]}).success,false);
  const items=Array.from({length:1001},(_,i)=>({...content.items[0],movie:{...content.items[0].movie,id:`many-${i}`}}));
  assert.equal(filmListContentSchema.safeParse({...content,items}).success,true);
  assert.equal(filmListContentSchema.safeParse({...content,visibility:'everyone'}).success,false);
});
async function createListTestDatabase(t: TestContext) {
  const engine = new PGlite();
  t.after(() => engine.close());
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return engine.query<T>(sql, values);
          const results = await engine.exec(sql);
          return { rows: (results.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  return { engine, repo: createListRepository(() => pool) };
}

test('lists persist independently and enforce owner, friendship, public and revision rules',async t=>{
  const { engine, repo } = await createListTestDatabase(t);
  let list=await repo.create('owner',content);
  assert.equal((await repo.mine('owner')).length,1);
  assert.equal((await repo.mine('other')).length,0);
  assert.equal((await repo.read(list.id,'owner')).items[0].note,'추천 이유');
  await assert.rejects(repo.read(list.id,null),denied);
  await assert.rejects(repo.read(list.id,'friend'),denied);
  await assert.rejects(repo.update('other',list.id,content,0),denied);
  await assert.rejects(repo.remove('other',list.id,0),denied);
  await engine.query("INSERT INTO scenelog.profiles(user_id,display_name) VALUES ('friend','친구')");
  await engine.query("INSERT INTO scenelog.friendships(requester_id,recipient_id,status) VALUES ('friend','owner','pending')");
  list=await repo.update('owner',list.id,{...content,visibility:'friends'},list.revision);
  await assert.rejects(repo.read(list.id,'friend'),denied);
  await engine.query("UPDATE scenelog.friendships SET status='accepted'");
  assert.equal((await repo.read(list.id,'friend')).id,list.id);
  await assert.rejects(repo.read(list.id,null),denied);
  await engine.query('DELETE FROM scenelog.friendships');
  await assert.rejects(repo.read(list.id,'friend'),denied);
  list=await repo.update('owner',list.id,{...content,visibility:'public'},list.revision);
  assert.equal((await repo.read(list.id,null)).title,content.title);
  await assert.rejects(repo.update('owner',list.id,content,0),denied);
  await engine.query("DELETE FROM scenelog.archive_movies WHERE user_id='owner'");
  assert.equal((await repo.read(list.id,null)).items.length,1);
  const second={movie:normalizeMovie(movies[1]),note:'두 번째'};
  list=await repo.update('owner',list.id,{...content,items:[second,...content.items]},list.revision);
  assert.equal((await repo.read(list.id,'owner')).items[0].movie.id,second.movie.id);
  await assert.rejects(repo.read(list.id,null),denied);
  const items=Array.from({length:1001},(_,i)=>({...content.items[0],movie:{...content.items[0].movie,id:`many-${i}`}}));
  list=await repo.update('owner',list.id,{...content,items},list.revision);
  assert.equal((await repo.read(list.id,'owner')).items.length,1001);
  await repo.remove('owner',list.id,list.revision);
  await assert.rejects(repo.read(list.id,'owner'),denied);
});

test("owner reads list choices, cover summaries and consistent poster pages without full movie rows", async t => {
  const { engine, repo } = await createListTestDatabase(t);
  const baseMovie = content.items[0].movie;
  const items = Array.from({ length: 1000 }, (_, index) => ({
    movie: { ...baseMovie, id: `movie-${index}`, title: `영화 ${index}`, description: `긴 줄거리 ${index}` },
    note: `추천 이유 ${index}`,
  }));
  const posters = items.map(({ movie: { id, title, poster } }) => ({ id, title, poster }));
  const largeList = await repo.create("owner", { ...content, items, visibility: "public" });
  const emptyList = await repo.create("owner", { ...content, title: "빈 리스트", items: [] });
  await repo.create("other", content);
  await engine.query("UPDATE scenelog.film_lists SET updated_at = '2026-01-01' WHERE id = $1", [emptyList.id]);

  const choices = [
    { id: largeList.id, title: content.title, itemCount: 1000 },
    { id: emptyList.id, title: emptyList.title, itemCount: 0 },
  ];
  assert.deepEqual(await repo.mineChoices("owner"), choices);
  assert.deepEqual(await repo.mineChoices("stranger"), []);
  assert.deepEqual(await repo.mineSummaries("owner"), [
    { ...choices[0], description: content.description, revision: largeList.revision, visibility: "public", posters: posters.slice(0, 8) },
    { ...choices[1], description: content.description, revision: emptyList.revision, visibility: "private", posters: [] },
  ]);
  const readPage = (offset: number) => repo.readOwnerPosters("owner", largeList.id, { offset, revision: largeList.revision });
  assert.deepEqual(await readPage(8), { posters: posters.slice(8, 24) });
  assert.deepEqual(await readPage(998), { posters: posters.slice(998) });
  assert.deepEqual(await readPage(1000), { posters: [] });
  assert.deepEqual(await readPage(Number.MAX_SAFE_INTEGER), { posters: [] });
  assert.deepEqual((await repo.mine("owner"))[0].items, items);
  assert.deepEqual((await repo.read(largeList.id, null)).items[8], items[8]);
  await assert.rejects(repo.readOwnerPosters("other", largeList.id, { offset: 8, revision: 0 }),
    (error: unknown) => error instanceof ApiError && error.status === 404);

  const updated = await repo.update("owner", largeList.id, { ...content, items: [...items].reverse() }, largeList.revision);
  await assert.rejects(readPage(8), (error: unknown) => error instanceof ApiError && error.status === 409);
  assert.deepEqual(await repo.readOwnerPosters("owner", largeList.id, { offset: 8, revision: updated.revision }),
    { posters: posters.toReversed().slice(8, 24) });
});

test("poster page parameters require nonnegative integer offset and a database revision", () => {
  assert.deepEqual(filmListPosterPageSchema.parse({ offset: "8", revision: "0" }), { offset: 8, revision: 0 });
  for (const invalid of [null, "", "-1", "1.5", "a", "9007199254740992"]) {
    assert.equal(filmListPosterPageSchema.safeParse({ offset: invalid, revision: "0" }).success, false);
    assert.equal(filmListPosterPageSchema.safeParse({ offset: "8", revision: invalid }).success, false);
  }
  assert.equal(filmListPosterPageSchema.safeParse({ offset: "8", revision: "2147483648" }).success, false);
});

test("owner summary, sharing choices and poster routes require an authenticated session", async () => {
  const listId = "f3a99236-ff5d-4021-aa8f-d31a2dd7ab9b";
  const responses = await Promise.all([
    readListIndex(new Request("http://localhost/api/lists?view=summary")),
    readListIndex(new Request("http://localhost/api/lists?view=choices")),
    readListPosters(
      new Request(`http://localhost/api/lists/${listId}/posters?offset=0&revision=0`),
      { params: Promise.resolve({ id: listId }) },
    ),
  ]);
  for (const response of responses) {
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, "AUTH_REQUIRED");
  }
});
