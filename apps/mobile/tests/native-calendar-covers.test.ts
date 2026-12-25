import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarCoverScope, createCalendarCoverStore, dayCover } from "../src/archive/calendar-covers";

const origin = "https://preview.example";
const scope = calendarCoverScope(origin, "viewer", "project-a");
const day = "2026-12-25";

function memoryStorage() {
  const files = new Map<string, string>();
  const open = async (storageScope: string) => ({
    async getItem(key: string) {
      return files.get(storageScope + "/" + key) ?? null;
    },
    async setItem(key: string, value: string) {
      assert.match(key, /^[\w.-]+$/);
      assert.notEqual(key, "guest-records");
      files.set(storageScope + "/" + key, value);
    },
  });
  return { files, open };
}

test("탭을 바로 다시 열어도 마지막 선택을 읽고 재시작 후에도 날짜별 선택을 유지한다", async () => {
  const { open } = memoryStorage();
  const store = createCalendarCoverStore(open);
  const first = store.select(scope, day, "first");
  const second = store.select(scope, day, "second");
  const nextDay = store.select(scope, "2026-12-26", "third");
  const reopened = store.load(scope);
  await Promise.all([first, second, nextDay]);
  const expected = { [day]: "second", "2026-12-26": "third" };
  assert.deepEqual(await reopened, expected);
  assert.deepEqual(await createCalendarCoverStore(open).load(scope), expected);
});

test("대표 포스터는 API 출처, 로그인 프로젝트, 계정과 기기 게스트별로 분리한다", async () => {
  const { open } = memoryStorage();
  const store = createCalendarCoverStore(open);
  await store.select(scope, day, "personal");
  const others = [
    calendarCoverScope("https://production.example", "viewer", "project-a"),
    calendarCoverScope(origin, "viewer", "project-b"),
    calendarCoverScope(origin, "other", "project-a"),
    calendarCoverScope(origin, null),
  ];
  for (const other of others) assert.deepEqual(await store.load(other), {});
  await store.select(calendarCoverScope(origin, null, "project-a"), day, "guest");
  assert.deepEqual(await store.load(calendarCoverScope(origin, null)), { [day]: "guest" });
  assert.deepEqual(await store.load(scope), { [day]: "personal" });
});

test("손상된 선택과 잘못된 날짜를 덮어쓰지 않고 다음 계정의 저장은 진행한다", async () => {
  const { open, files } = memoryStorage();
  const store = createCalendarCoverStore(open);
  await store.select(scope, day, "first");
  const [path] = files.keys();
  const damaged = JSON.stringify({ [day]: 123 });
  files.set(path, damaged);
  await assert.rejects(store.load(scope));
  await assert.rejects(store.select(scope, day, "second"));
  assert.equal(files.get(path), damaged);
  const guest = calendarCoverScope(origin, null);
  await assert.rejects(store.select(guest, "2026-02-31", "first"));
  await assert.rejects(store.select(guest, day, "invalid/id"));
  assert.deepEqual(await store.select(guest, day, "third"), { [day]: "third" });
});

test("대표 관람 삭제나 날짜 이동 후에는 남아 있는 최신 기록으로 돌아간다", () => {
  const entries = [{ id: "latest" }, { id: "older" }];
  assert.equal(dayCover(entries, "older"), entries[1]);
  assert.equal(dayCover(entries, "removed"), entries[0]);
  assert.equal(dayCover([], "removed"), undefined);
});
