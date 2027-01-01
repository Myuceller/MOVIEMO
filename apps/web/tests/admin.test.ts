import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { POST, PATCH } from "../src/app/api/admin/route";
import { safeAuthReturnPath } from "../src/lib/supabase/auth-return-path";
import { createCleanupDatabase } from "./cleanup-database";

const admin = randomUUID();
const member = randomUUID();
const guest = randomUUID();

function call(body: object, token: string = admin, method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (token) headers.set("Authorization", "Bearer " + token);
  const request = new Request("https://example.test/api/admin", {
    method,
    headers,
    body: JSON.stringify(body),
  });
  return method === "PATCH" ? PATCH(request) : POST(request);
}

test("관리자 로그인은 지정한 화면으로 복귀한다", () => {
  assert.equal(safeAuthReturnPath("/admin"), "/admin");
  assert.equal(safeAuthReturnPath("/admin/other"), "/app");
});

test("관리자 전용 조회와 신고 단위 제한을 격리된 DB에서 검증한다", async (t) => {
  const { db, pool } = await createCleanupDatabase(t);
  const globals = globalThis as typeof globalThis & { moviemoPool?: unknown };
  const previous = globals.moviemoPool;
  globals.moviemoPool = pool;
  const original = { ...process.env };
  const keys = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "MOVIEMO_ADMIN_USER_IDS"];
  t.after(() => {
    globals.moviemoPool = previous;
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.example.test";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  t.mock.method(globalThis, "fetch", async (_url: unknown, options: RequestInit) => {
    const id = new Headers(options.headers).get("authorization")?.slice(7);
    return Response.json({ id, is_anonymous: id === guest, created_at: "2026-01-01T00:00:00Z" });
  });
  const overview = { view: "overview", period: 7 };
  process.env.MOVIEMO_ADMIN_USER_IDS = "";
  assert.equal((await call(overview)).status, 403);
  process.env.MOVIEMO_ADMIN_USER_IDS = admin + "," + guest;
  assert.equal((await call(overview, "")).status, 401);
  assert.equal((await call(overview, member)).status, 403);
  assert.equal((await call(overview, guest)).status, 401);
  process.env.MOVIEMO_ADMIN_USER_IDS = admin;
  assert.equal((await call({ view: "overview", period: 10 })).status, 400);
  const empty = await call(overview);
  assert.equal(empty.status, 200);
  assert.equal((await empty.json()).profiles, 0);
  const report = randomUUID();
  await db.exec(`
    INSERT INTO auth.users(id,is_anonymous) VALUES ('${member}',false),('${guest}',true);
    INSERT INTO moviemo.profiles(user_id,display_name) VALUES ('${member}','회원하나'), ('${guest}','게스트둘');
    INSERT INTO moviemo.archive_owners(user_id) VALUES ('${member}');
    INSERT INTO moviemo.archive_movies(user_id,movie_id,position,metadata)
      VALUES ('${member}','42',0,'{"id":"42","title":"영화","genres":["코미디","음악","음악"]}');
    INSERT INTO moviemo.viewing_logs(user_id,id,movie_id,position,rating_tenths,review,spoiler,created_at)
      VALUES ('${member}','first','42',0,40,'비공개본문',false,now()),
             ('${member}','again','42',1,NULL,' ',false,now()),
             ('${member}','old','42',2,20,'',false,now() - interval '12 days');
    INSERT INTO moviemo.member_reports(id,reporter_id,target_user_id,target_type,target_id,reason)
      VALUES ('${report}','${member}','${guest}','profile','','spam');
  `);
  const response = await call(overview);
  assert.match(response.headers.get("cache-control")!, /no-store/);
  const data = await response.json();
  assert.equal(data.profiles, 2);
  assert.equal(data.guests, 1);
  assert.equal(data.reported, 1);
  assert.equal(data.restricted, 0);
  assert.deepEqual(data.previous, { average: 2, joined: 0, records: 1, writers: 1, reviews: 0 });
  assert.equal(data.writers, 1);
  assert.equal(data.days.length, 7);
  assert.equal(data.days.at(-1).records, 2);
  assert.equal(data.days.at(-1).reviews, 1);
  assert.equal(data.movies[0].count, 2);
  assert.equal(data.genres.length, 2);
  assert.equal(data.genres.find((genre: { name: string }) => genre.name === "음악").count, 2);
  assert.equal(data.average, 4);
  assert.equal(data.recent.length, 2);
  assert.ok(!("pending" in data.recent[0]));
  assert.ok(!JSON.stringify(data).includes("비공개본문"));
  const users = { view: "users", page: 1, filter: "guests", search: "게스트", order: "records" };
  const list = await (await call(users)).json();
  assert.equal(list.total, 1);
  assert.equal(list.items[0].pending, 1);
  assert.equal((await (await call({ ...users, search: "%" })).json()).total, 0);
  const detail = await (await call({ view: "user", id: member })).json();
  assert.equal(detail.profile.records, 3);
  assert.equal(detail.uniqueMovies, 1);
  assert.ok(!JSON.stringify(detail).includes("비공개본문"));
  const stats = await (await call({ view: "titles", period: 30 })).json();
  assert.equal(stats.titles.find((row: { id: string }) => row.id === "first-seat").equipped, 2);
  assert.equal(stats.titles.find((row: { id: string }) => row.id === "first-seat").holders, 2);

  // 한국 날짜 경계 양쪽에 획득 이력을 배치해 집계와 명단을 대조한다.
  await db.exec(`
    INSERT INTO moviemo.user_achievements(user_id, title_id, unlocked_at)
    VALUES ('${guest}', 'horror-10', ((now() AT TIME ZONE 'Asia/Seoul')::date - 6)::timestamp AT TIME ZONE 'Asia/Seoul'),
           ('${member}', 'horror-10', ((now() AT TIME ZONE 'Asia/Seoul')::date - 6)::timestamp AT TIME ZONE 'Asia/Seoul' - interval '1 second');
    UPDATE moviemo.profiles SET equipped_title = 'horror-10' WHERE user_id = '${member}';
  `);
  const audience = { id: "horror-10", mode: "holders", period: 7 };
  const directory = { ...users, filter: "all", search: "", audience };
  const titleData = await (await call({ view: "titles", period: 7 })).json();
  const title = titleData.titles.find((row: { id: string }) => row.id === audience.id);
  assert.deepEqual(title, { id: "horror-10", holders: 2, equipped: 1, recent: 1 });
  assert.equal((await (await call(directory)).json()).total, 2);
  for (const [mode, expectedId] of [
    ["recent", guest],
    ["equipped", member],
  ]) {
    const results = await (await call({ ...directory, audience: { ...audience, mode } })).json();
    assert.equal(results.total, 1);
    assert.equal(results.items[0].id, expectedId);
  }
  assert.equal((await (await call({ ...directory, filter: "guests", search: "회원" })).json()).total, 0);
  assert.equal((await call({ ...directory, audience: { ...audience, id: "unknown" } })).status, 400);
  assert.equal((await call(directory, member)).status, 403);

  const decision = { userId: guest, caseId: report, action: "restrict", confirmed: true };
  assert.equal((await call(decision, member, "PATCH")).status, 403);
  assert.equal((await call({ ...decision, userId: admin }, admin, "PATCH")).status, 403);
  assert.equal((await call(decision, guest, "PATCH")).status, 401);
  assert.equal((await call({ ...decision, userId: member }, admin, "PATCH")).status, 409);
  assert.equal((await call({ ...decision, confirmed: false }, admin, "PATCH")).status, 400);
  assert.equal((await call(decision, admin, "PATCH")).status, 200);
  assert.equal((await call(decision, admin, "PATCH")).status, 409);
  const afterDecision = await (await call(overview)).json();
  assert.equal(afterDecision.reported, 0);
  assert.equal(afterDecision.restricted, 1);
  assert.equal((await (await call({ ...users, filter: "restricted" })).json()).total, 1);
  assert.equal((await call({ ...decision, action: "restore" }, admin, "PATCH")).status, 200);
  assert.equal((await (await call({ ...users, filter: "restricted" })).json()).total, 0);
  assert.equal((await db.query("SELECT 1 FROM moviemo.moderation_actions")).rows.length, 2);
});
