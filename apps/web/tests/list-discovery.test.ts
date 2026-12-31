import assert from "node:assert/strict";
import { test } from "node:test";
import { GET as getOverview } from "../src/app/api/list-discovery/route";
import { GET as getDetail } from "../src/app/api/list-discovery/[id]/route";
import { GET as getSharedList, PUT as editList } from "../src/app/api/lists/[id]/route";
import { GET as getSharedTierList, PUT as editTierList } from "../src/app/api/tier-lists/[id]/route";
import { PUT as saveList } from "../src/app/api/list-discovery/[id]/saved/route";
import {
  GET as getExposure,
  PUT as changeExposure,
} from "../src/app/api/list-discovery/[id]/exposure/route";
import { curatedLists } from "../src/server/film-lists/curated";
import { createDiscoveryRepository } from "../src/server/film-lists/discovery";
import { createListRepository } from "../src/server/film-lists/repository";
import { createTierListRepository } from "../src/server/tier-lists/repository";
import { ApiError } from "../src/server/http/errors";
import type { DatabasePool } from "../src/server/db/pool";
import { getSupabaseAuth } from "../src/server/supabase/auth";
import type { FilmListContent } from "../src/types/film-list";
import type { DiscoveryOverview } from "../src/types/list-discovery";
import { createCleanupDatabase } from "./cleanup-database";

const director = curatedLists.find(list => list.id === "bong-joon-ho");
assert.ok(director);
const content: FilmListContent = {
  title: "집에서 보는 영화",
  visibility: "public",
  description: "집에서 만나는 장편 영화",
  items: director.items.slice(0, 5).map(({ movie }) => ({ movie, note: "메모는 상세 화면만" })),
};
const notFound = (error: unknown) => error instanceof ApiError && error.status === 404;
const conflict = (error: unknown) => error instanceof ApiError && error.status === 409;

test("관람 진행률은 재관람을 한 번만 세고 미평가와 0점을 구분한다", async t => {
  const { db, pool } = await createCleanupDatabase(t);
  const discovery = createDiscoveryRepository(curatedLists, () => pool);
  const lists = createListRepository(() => pool);
  const list = await lists.create("author", content);
  await discovery.setExposure("author", list.id, true, list.revision);
  await db.exec("INSERT INTO moviemo.archive_owners(user_id) VALUES ('viewer')");
  const [first, second, third, fourth, fifth] = content.items.map(item => item.movie.id);
  await db.query(
    `INSERT INTO moviemo.archive_movies(user_id, movie_id, position, metadata)
       SELECT 'viewer', id, 0, jsonb_build_object('id', id) FROM unnest($1::text[]) id`,
    [[first, second, third, fourth, fifth]],
  );
  await db.query(
    `INSERT INTO moviemo.viewing_logs
       (user_id, id, movie_id, position, rating_tenths, review, spoiler, created_at)
       VALUES ('viewer', 'a', $1, 0, 15, '', false, '2026-01-01'),
              ('viewer', 'b', $1, 1, 40, '', false, '2026-02-01'),
              ('viewer', 'c', $2, 2, 47, '', false, '2026-02-02'),
              ('viewer', 'd', $3, 3, 50, '', false, '2026-02-03'),
              ('viewer', 'e', $3, 4, NULL, '', false, '2026-02-03'),
              ('viewer', 'f', $4, 5, 0, '', false, '2026-02-04')`,
    [first, second, third, fourth],
  );
  await db.query("INSERT INTO moviemo.watchlist VALUES ('viewer', $1, 0)", [fifth]);

  const overview = await discovery.overview("viewer");
  const [memberList] = overview.members;
  assert.equal(memberList.id, list.id);
  assert.equal(memberList.watchedCount, 4);
  assert.equal(memberList.likedCount, 2);
  assert.equal(memberList.posters.length, 4);
  assert.doesNotMatch(JSON.stringify(memberList), /메모는 상세 화면만|ownerId|"items"|"movieIds"/);
  assert.equal(overview.curated.find(item => item.id === director.id)?.watchedCount, 4);
  assert.ok(overview.recommended.some(item => item.id === list.id));
  const detail = await discovery.detail("viewer", list.id);
  assert.equal(detail.ownerId, "author");
  assert.equal(detail.items[0].note, content.items[0].note);
  assert.deepEqual(detail.items.map(item => [item.watched, item.rating]), [
    [true, 4], [true, 4.7], [true, null], [true, 0], [false, null],
  ]);
  assert.equal((await discovery.detail(null, list.id)).watchedCount, 0);
  assert.equal((await discovery.detail("other", list.id)).likedCount, 0);

  await discovery.setSaved("viewer", list.id, true);
  // 테스트 DB에서 두 저장이 같은 시각으로 기록돼도 최신순을 검증할 수 있게 한다.
  await db.query(
    "UPDATE moviemo.list_bookmarks SET saved_at = saved_at - interval '1 minute' WHERE member_list_id = $1",
    [list.id],
  );
  await discovery.setSaved("viewer", director.id, true);
  await discovery.setSaved("viewer", director.id, true);
  const savedOverview = await discovery.overview("viewer");
  assert.deepEqual(savedOverview.saved.map(item => item.id), [director.id, list.id]);
  assert.ok(savedOverview.saved.every(item => item.saved && item.watchedCount === 4));
  assert.ok(savedOverview.recommended.every(item => !item.saved));
  assert.equal((await discovery.overview("other")).saved.length, 0);
  assert.equal((await discovery.detail("viewer", director.id)).saved, true);
  await discovery.setSaved("viewer", list.id, false);
  await discovery.setSaved("viewer", list.id, false);
  assert.equal((await discovery.detail("viewer", list.id)).saved, false);
  assert.equal((await db.query("SELECT * FROM moviemo.watchlist")).rows.length, 1);
  await db.query(
    `INSERT INTO moviemo.viewing_logs
       (user_id, id, movie_id, position, rating_tenths, review, spoiler, created_at)
       VALUES ('viewer','g',$1,6,50,'',false,'2026-02-08')`,
    [fifth],
  );
  const completed = await discovery.overview("viewer");
  assert.equal(completed.members[0].watchedCount, 5);
  assert.ok(!completed.recommended.some(item => item.id === list.id));
  await db.exec("DELETE FROM moviemo.profiles WHERE user_id = 'viewer'");
  assert.equal((await discovery.overview("viewer")).saved.length, 0);
});

test("작품상과 각색상을 따로 저장하고 둘러보기에는 영화상 대표 카드만 표시한다", async t => {
  const { db, pool } = await createCleanupDatabase(t);
  const discovery = createDiscoveryRepository(curatedLists, () => pool);
  const adapted = await discovery.detail(null, "oscars-adapted");
  const winner = adapted.items.find(item => item.awardYear === 2023);
  assert.ok(winner);
  assert.equal(winner.movie.title, "위민 토킹");
  assert.doesNotMatch(JSON.stringify(adapted), /"editions"|"posterPath"/);
  await db.exec("INSERT INTO moviemo.archive_owners(user_id) VALUES ('reader')");
  await db.query(
    `INSERT INTO moviemo.archive_movies(user_id, movie_id, position, metadata)
     VALUES ('reader', $1, 0, jsonb_build_object('id', $1::text))`,
    [winner.movie.id],
  );
  await db.query(
    `INSERT INTO moviemo.viewing_logs
     (user_id, id, movie_id, position, rating_tenths, review, spoiler, created_at)
     VALUES ('reader', 'watched', $1, 0, 40, '', false, '2026-01-01')`,
    [winner.movie.id],
  );
  await discovery.setSaved("reader", "oscars", true);
  await discovery.setSaved("reader", "oscars-adapted", true);
  const overview = await discovery.overview("reader");
  assert.equal(overview.curated.filter(list => list.kind === "award").length, 14);
  assert.deepEqual(overview.saved.map(list => [list.id, list.watchedCount]), [
    ["oscars-adapted", 1], ["oscars", 0],
  ]);
  assert.equal((await discovery.detail("reader", "oscars-adapted")).watchedCount, 1);
  await discovery.setSaved("reader", "oscars", false);
  assert.deepEqual((await discovery.overview("reader")).saved.map(list => list.id), ["oscars-adapted"]);
});

test("선댄스 관객상 수상작만 봤으면 심사위원대상 목록은 저장해도 관람 편수가 그대로다", async t => {
  const { db, pool } = await createCleanupDatabase(t);
  const discovery = createDiscoveryRepository(curatedLists, () => pool);
  const audience = await discovery.detail(null, "sundance-audience");
  const winner = audience.items.find(item => item.awardYear === 2025);
  assert.ok(winner);
  assert.equal(winner.movie.title, "트윈리스");
  await db.exec("INSERT INTO moviemo.archive_owners(user_id) VALUES ('viewer')");
  await db.query(
    `INSERT INTO moviemo.archive_movies(user_id, movie_id, position, metadata)
     VALUES ('viewer', $1, 0, jsonb_build_object('id', $1::text))`,
    [winner.movie.id],
  );
  await db.query(
    `INSERT INTO moviemo.viewing_logs
     (user_id, id, movie_id, position, rating_tenths, review, spoiler, created_at)
     VALUES ('viewer', 'watched', $1, 0, 45, '', false, '2026-01-01')`,
    [winner.movie.id],
  );
  await discovery.setSaved("viewer", "sundance", true);
  await discovery.setSaved("viewer", "sundance-audience", true);
  const overview = await discovery.overview("viewer");
  assert.deepEqual(overview.saved.map(list => [list.id, list.watchedCount]), [
    ["sundance-audience", 1], ["sundance", 0],
  ]);
  assert.equal(overview.curated.some(list => list.id === "sundance-audience"), false);
});

test("전체 공개 한정으로 소유자가 발견에 동의해야 하며 비공개 전환·차단·제재를 반영한다", async t => {
  const { db, pool } = await createCleanupDatabase(t);
  const discovery = createDiscoveryRepository(curatedLists, () => pool);
  const lists = createListRepository(() => pool);
  let list = await lists.create("author", content);
  const saveMemberList = () => discovery.setSaved("reader", list.id, true);
  const expose = () => discovery.setExposure("author", list.id, true, list.revision);
  const readList = () => discovery.detail("reader", list.id);

  assert.equal(await discovery.exposure("author", list.id), false);
  assert.equal((await lists.read(list.id, null)).listed, false);
  assert.equal((await discovery.overview(null)).members.length, 0);
  await assert.rejects(saveMemberList(), notFound);
  await assert.rejects(readList(), notFound);
  await assert.rejects(discovery.exposure("reader", list.id), notFound);
  await assert.rejects(discovery.setExposure("reader", list.id, true, 0), notFound);
  await assert.rejects(discovery.setExposure("author", list.id, true, 1), conflict);
  await assert.rejects(discovery.setSaved("reader", "unknown-curated-id", true), notFound);
  const empty = await lists.create("author", { ...content, items: [] });
  await assert.rejects(discovery.setExposure("author", empty.id, true, 0), conflict);

  await expose();
  await expose();
  assert.equal(await discovery.exposure("author", list.id), true);
  assert.equal((await lists.read(list.id, null)).listed, true);
  assert.equal((await discovery.overview(null)).members.length, 1);
  assert.equal((await discovery.overview("author")).members.length, 0);
  await saveMemberList();
  assert.equal((await discovery.overview("reader")).saved.length, 1);

  await db.exec("INSERT INTO moviemo.member_blocks(blocker_id, blocked_id) VALUES ('author','reader')");
  await assert.rejects(readList(), notFound);
  await assert.rejects(saveMemberList(), notFound);
  assert.equal((await discovery.overview("reader")).saved.length, 0);
  assert.equal((await discovery.overview("reader")).members.length, 0);
  assert.equal((await discovery.detail(null, list.id)).id, list.id);
  await db.exec(`
    DELETE FROM moviemo.member_blocks;
    INSERT INTO moviemo.contribution_restrictions VALUES
      (gen_random_uuid(), 'author', now() + interval '2 days');
  `);
  await assert.rejects(discovery.detail(null, list.id), notFound);
  assert.equal((await discovery.overview(null)).members.length, 0);
  assert.equal((await discovery.overview("reader")).saved.length, 0);
  await db.exec("DELETE FROM moviemo.contribution_restrictions");

  list = await lists.update("author", list.id, { ...content, visibility: "friends" }, list.revision);
  assert.equal(await discovery.exposure("author", list.id), false);
  await assert.rejects(expose(), conflict);
  await assert.rejects(saveMemberList(), notFound);
  list = await lists.update("author", list.id, content, list.revision);
  await assert.rejects(readList(), notFound);
  await expose();
  assert.equal((await readList()).saved, false);
  await saveMemberList();
  await discovery.setExposure("author", list.id, false, 0);
  await assert.rejects(readList(), notFound);
  await expose();
  assert.equal((await readList()).saved, false);
  await saveMemberList();
  await lists.remove("author", list.id, list.revision);
  assert.equal((await db.query("SELECT * FROM moviemo.list_bookmarks")).rows.length, 0);
});

test("비회원은 DB 연결 없이 선정작을 보고 인증 없는 쓰기와 잘못된 인증은 거절한다", async () => {
  const unavailable = createDiscoveryRepository(curatedLists, () => {
    throw new Error("offline");
  });
  const overview = await unavailable.overview(null);
  assert.equal(overview.membersUnavailable, true);
  const primary = curatedLists.filter(list => !list.award || list.award.primaryId === list.id);
  assert.deepEqual(overview.curated.map(list => list.id), primary.map(list => list.id));
  await assert.rejects(unavailable.overview("reader"), { status: 503 });
  const context = { params: Promise.resolve({ id: director.id }) };
  const request = new Request("http://localhost/api/list-discovery");
  const response = await getDetail(request, context);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("vary"), "Authorization");
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  assert.equal((await response.json()).items.length, director.items.length);
  const malformed = new Request(request, { headers: { Authorization: "invalid" } });
  assert.equal((await getOverview(malformed)).status, 401);
  assert.equal((await getDetail(malformed, context)).status, 401);
  assert.equal((await getExposure(request, context)).status, 401);
  const write = new Request(request, { method: "PUT" });
  assert.equal((await changeExposure(write, context)).status, 401);
  assert.equal((await saveList(write, context)).status, 401);
});

test("인증된 API에서 계정별로 저장하며 제재 중에는 게시 취소만 허용한다", async t => {
  const { db, pool } = await createCleanupDatabase(t);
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
  t.mock.method(getSupabaseAuth(), "getUser", async (userId: string) => ({
    data: { user: { id: userId, is_anonymous: userId === "guest", created_at: "2025-01-01T00:00:00Z" } },
    error: null,
  }));
  function request(userId: string, body?: object) {
    return new Request("http://localhost/api/list-discovery", {
      method: body ? "PUT" : "GET",
      headers: { Authorization: `Bearer ${userId}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  function revalidateOverview(userId: string, etag: string) {
    const conditionalRequest = request(userId);
    conditionalRequest.headers.set("If-None-Match", etag);
    return getOverview(conditionalRequest);
  }

  const list = await createListRepository().create("author", content);
  const context = { params: Promise.resolve({ id: list.id }) };
  const options = { listed: true, revision: list.revision };
  assert.equal((await changeExposure(request("other", options), context)).status, 404);
  assert.equal((await changeExposure(request("author", options), context)).status, 200);
  assert.deepEqual(await (await getExposure(request("author"), context)).json(), { listed: true });
  const initial = await getOverview(request("reader"));
  const initialTag = initial.headers.get("etag");
  assert.ok(initialTag);
  const overview: DiscoveryOverview = await initial.json();

  await t.test("게스트는 북마크할 수 있지만 타인 목록의 수정·게시와 차단 후 조회는 할 수 없다", async () => {
    const tierList = await createTierListRepository().create("author", {
      title: "공개 티어표",
      visibility: "public",
      ranks: [{ id: "s", name: "최고" }],
      items: [],
    });
    const tierContext = { params: Promise.resolve({ id: tierList.id }) };
    const guestOverview = await getOverview(request("guest"));
    assert.equal(guestOverview.status, 200);
    assert.equal((await guestOverview.json()).members[0].id, list.id);
    const guestTag = guestOverview.headers.get("etag");
    assert.ok(guestTag);
    assert.equal((await getDetail(request("guest"), context)).status, 200);
    assert.equal((await getSharedList(request("guest"), context)).status, 200);
    assert.equal((await getSharedTierList(request("guest"), tierContext)).status, 200);
    for (const saved of [true, true, false, true]) {
      assert.equal((await saveList(request("guest", { saved }), context)).status, 200);
      const directory = await (await getOverview(request("guest"))).json();
      assert.equal(directory.saved.length, saved ? 1 : 0);
    }
    assert.equal((await changeExposure(request("guest", options), context)).status, 404);
    assert.equal((await editList(request("guest", { content, revision: list.revision }), context)).status, 409);
    const tierContent = { title: "수정", ranks: tierList.ranks, visibility: "public", items: [] };
    assert.equal((await editTierList(request("guest", { content: tierContent, revision: tierList.revision }), tierContext)).status, 409);

    await db.exec("INSERT INTO moviemo.member_blocks(blocker_id, blocked_id) VALUES ('guest', 'author')");
    const blocked = await revalidateOverview("guest", guestTag);
    assert.equal(blocked.status, 200);
    const blockedOverview = await blocked.json();
    assert.deepEqual(blockedOverview.members, []);
    assert.deepEqual(blockedOverview.saved, []);
    assert.equal((await saveList(request("guest", { saved: true }), context)).status, 404);
    assert.equal((await getDetail(request("guest"), context)).status, 404);
    assert.equal((await getSharedList(request("guest"), context)).status, 404);
    assert.equal((await getSharedTierList(request("guest"), tierContext)).status, 404);
    const visitor = new Request("http://localhost/api/list-discovery/" + list.id);
    assert.equal((await getDetail(visitor, context)).status, 200);
  });

  await t.test("미리보기에는 선정작, 감독, 공개 회원 리스트 세 장만 순서대로 담는다", async () => {
    const preview = await getOverview(new Request("http://localhost/api/list-discovery?view=preview"));
    assert.equal(preview.status, 200);
    const firstDirector = overview.curated.find(card => card.kind === "director");
    assert.ok(firstDirector);
    assert.equal(overview.members[0].id, list.id);
    assert.deepEqual(await preview.json(), {
      lists: [overview.curated[0], firstDirector, overview.members[0]],
    });
  });

  await t.test("내용이 같아도 인증된 같은 계정에서만 목록을 재사용한다", async () => {
    const unchanged = await revalidateOverview("reader", initialTag);
    assert.equal(unchanged.status, 304);
    assert.equal(unchanged.body, null);
    assert.equal(unchanged.headers.get("etag"), initialTag);
    assert.equal(unchanged.headers.get("vary"), "Authorization");
    assert.equal(unchanged.headers.get("cache-control"), "private, no-store");

    const other = await revalidateOverview("other", initialTag);
    assert.equal(other.status, 200);
    assert.deepEqual(await other.json(), overview);
    const invalid = request("reader");
    invalid.headers.set("If-None-Match", initialTag);
    invalid.headers.set("Authorization", "invalid");
    assert.equal((await getOverview(invalid)).status, 401);
  });

  const spoofed = request("reader", { saved: true, userId: "other" });
  assert.equal((await saveList(spoofed, context)).status, 400);
  assert.equal((await saveList(request("reader", { saved: true }), context)).status, 200);
  const own = await revalidateOverview("reader", initialTag);
  assert.equal(own.status, 200);
  const savedTag = own.headers.get("etag");
  assert.ok(savedTag);
  assert.notEqual(savedTag, initialTag);
  assert.equal((await own.json()).saved[0].id, list.id);
  const otherDetail = await getDetail(request("other"), context);
  assert.equal((await otherDetail.json()).saved, false);

  await db.exec(`
    INSERT INTO moviemo.contribution_restrictions VALUES
      (gen_random_uuid(), 'author', now() + interval '1 day');
  `);
  const revoke = request("author", { ...options, listed: false });
  assert.equal((await changeExposure(revoke, context)).status, 200);
  assert.equal((await changeExposure(request("author", options), context)).status, 403);
  assert.equal((await getDetail(request("reader"), context)).status, 404);
  const withdrawn = await revalidateOverview("reader", savedTag);
  assert.equal(withdrawn.status, 200);
  const updated: DiscoveryOverview = await withdrawn.json();
  assert.deepEqual(updated.members, []);
  assert.deepEqual(updated.saved, []);
});
