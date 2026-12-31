import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { GET as search } from "../src/app/api/search/route";
import { GET as getPerson } from "../src/app/api/people/[id]/route";
import type { DatabasePool } from "../src/server/db/pool";
import { getSupabaseAuth } from "../src/server/supabase/auth";
import type { SearchResponse } from "../src/types/search";
import { createCleanupDatabase } from "./cleanup-database";

test("비회원, 앱 게스트, 회원 모두 영어 통합검색에서 인물과 출연작을 같은 언어로 조회한다", async context => {
  const { db, pool } = await createCleanupDatabase(context, { enableAuthTriggers: true });
  const guestId = randomUUID();
  const memberId = randomUUID();
  await db.query("INSERT INTO auth.users (id, is_anonymous) VALUES ($1, true), ($2, false)", [guestId, memberId]);
  const globals = globalThis as typeof globalThis & { moviemoPool?: DatabasePool };
  const previousPool = globals.moviemoPool;
  const previousEnv = process.env;
  globals.moviemoPool = pool;
  process.env = {
    ...previousEnv,
    TMDB_READ_ACCESS_TOKEN: "mock-tmdb",
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  };
  context.after(() => {
    globals.moviemoPool = previousPool;
    process.env = previousEnv;
  });
  context.mock.method(getSupabaseAuth(), "getUser", async (token: string) => {
    const isGuest = token === "guest";
    return {
      data: { user: { id: isGuest ? guestId : memberId, created_at: "2025-01-01T00:00:00Z", is_anonymous: isGuest } },
      error: null,
    };
  });

  const calls: URL[] = [];
  const person = { id: 15, name: "A. Lee", known_for_department: "Acting" };
  const movie = {
    id: 9, title: "The Hill", original_title: "언덕", genre_ids: [18],
    vote_average: 7, vote_count: 10, character: "Alex",
  };
  const page = { page: 1, total_results: 1, total_pages: 1 };
  context.mock.method(globalThis, "fetch", async (input: URL) => {
    calls.push(input);
    switch (input.pathname) {
      case "/3/search/person":
        return Response.json({ ...page, results: [person] });
      case "/3/search/movie":
        return Response.json({ ...page, results: [movie] });
      case "/3/genre/movie/list":
        return Response.json({ genres: [{ id: 18, name: "Drama" }] });
      case "/3/person/15":
        return Response.json({ ...person, movie_credits: { cast: [movie] } });
      default:
        throw new Error(`예상하지 않은 TMDB 요청 ${input.pathname}`);
    }
  });

  function searchFor(query: string, token?: string) {
    return search(new Request("https://example.test/api/search?language=en&" + query, {
      headers: token ? { Authorization: "Bearer " + token } : {},
    }));
  }

  assert.equal((await searchFor("q=Lee&category=person", "invalid token")).status, 401);
  assert.equal((await searchFor("q=%20")).status, 400);
  assert.equal((await searchFor("q=%00")).status, 400);
  assert.equal((await searchFor("q=Lee&category=person&region=US", "member")).status, 400);
  assert.equal((await searchFor("q=Lee&category=person&language=ko", "member")).status, 400);
  assert.equal((await searchFor("q=Lee&category=person&extra=1", "member")).status, 400);
  assert.equal(calls.length, 0);

  for (const token of [undefined, "guest", "member"]) {
    const response = await searchFor("q=Lee&category=person", token);
    const result: SearchResponse = await response.json();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.equal(result.people?.items[0].department, "Acting");
    assert.equal(result.users, null);
  }

  const movieSearch: SearchResponse = await (await searchFor("q=Hill&category=movie", "member")).json();
  assert.equal(movieSearch.movies?.items[0].title, "The Hill");
  assert.equal(movieSearch.users, null);

  const detail = await getPerson(new Request("https://example.test/api/people/15?language=en"), {
    params: Promise.resolve({ id: "15" }),
  });
  const { data } = await detail.json();
  assert.equal(data.movies[0].title, "The Hill");
  assert.equal(data.movies[0].character, "Alex");
  assert.deepEqual(data.movies[0].genres, ["드라마"]);
  assert.equal(calls.length, 7);
  assert.ok(calls.every(url => url.searchParams.get("language") === "en-US"));

  const all: SearchResponse = await (await searchFor("q=Hill")).json();
  assert.equal(all.movies?.items[0].title, "The Hill");
  assert.equal(all.people?.items[0].name, "A. Lee");
  assert.deepEqual(all.users?.items, []);
  assert.equal(all.users?.error, undefined);
});
