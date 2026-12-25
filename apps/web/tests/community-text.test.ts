import { test } from "node:test";
import assert from "node:assert/strict";
import { createCleanupDatabase } from "./cleanup-database";
import { createPublicReader } from "../src/server/social/public-repository";
import { initialProfileName, validateNickname } from "../src/lib/profile-name";
import { requireShareableGroupAction, requireShareableList, requireShareableText } from "../src/server/moderation/content-filter";
import { ApiError } from "../src/server/http/errors";

const threat = "너 집 주소를 뿌린다";
const isFiltered = (error: unknown) => error instanceof ApiError && error.code === "CONTENT_FILTERED";

test("표현 필터는 직접적 협박과 반복 링크를 걸러 내고 일반 영화 감상과 비공개 목록은 허용한다", () => {
  requireShareableText("살인 사건을 다룬 스릴러인데도 웃음이 났다. 마지막 장면은 아쉽다.");
  assert.throws(() => requireShareableText("https://example.invalid ".repeat(3)), isFiltered);
  assert.throws(() => requireShareableText("너 집\u200b 주소를 뿌린다"), isFiltered);
  assert.ok(validateNickname(threat));
  assert.equal(initialProfileName("example-user", threat), "영화친구 example-");
  const content = { title: "나의 영화", description: threat, items: [] };
  requireShareableList({ ...content, visibility: "private" });
  assert.throws(() => requireShareableList({ ...content, visibility: "friends" }), isFiltered);
  assert.throws(() => requireShareableList({
    title: content.title, visibility: "public", ranks: [{ id: "1", name: threat }], items: [],
  }), isFiltered);
  assert.throws(() => requireShareableGroupAction({ action: "list", groupId: "group", listId: "list", note: threat }), isFiltered);
});

test("기존 비공개 기록을 공개로 전환하면 피드의 감상만 가리고 개인 기록과 별점은 보존한다", async t => {
  const { db, pool } = await createCleanupDatabase(t);
  await db.exec(`
    INSERT INTO moviemo.profiles(user_id, display_name) VALUES ('writer', '관객');
    INSERT INTO moviemo.archive_owners(user_id) VALUES ('writer');
    INSERT INTO moviemo.archive_movies(user_id, movie_id, position, metadata)
      VALUES ('writer','1',0,'{"id":"1"}'::jsonb);
  `);
  await db.query(`INSERT INTO moviemo.viewing_logs(user_id, id, movie_id, position, rating_tenths, review, spoiler, created_at)
    VALUES ('writer', 'old-log', '1', 0, 45, $1, false, now())`, [threat]);
  const read = createPublicReader(() => pool);
  assert.equal((await read({ q: "" })).records.length, 0);
  await db.exec("UPDATE moviemo.profiles SET collection_visibility = 'public' WHERE user_id = 'writer'");
  const [record] = (await read({ q: "" })).records;
  assert.equal(record.rating, 4.5);
  assert.match(record.review, /숨겼어요/);
  assert.equal((await db.query<{ review: string }>("SELECT review FROM moviemo.viewing_logs")).rows[0].review, threat);
});
