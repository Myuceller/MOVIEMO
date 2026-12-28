import assert from "node:assert/strict";
import { test } from "node:test";
import { createGuestDraftStore, guestDraftScope } from "../src/list-guest-store";
import type { BoardDraft } from "../src/list-model";

const testScope = guestDraftScope("https://app.example", "project", "anonymous-1");
const draft: BoardDraft = {
  title: "", description: "", visibility: "private",
  ranks: [{ id: "S", name: "" }],
  items: [{
    rankId: "S", note: "",
    movie: {
      id: "10", title: "한밤의 영화", originalTitle: "", year: null, genres: ["드라마"],
      poster: "/images/poster-placeholder.svg", source: "tmdb", rating: null, director: null,
      runtime: null, description: "", detailLoaded: false,
    },
  }],
};

function createDevice() {
  const data = new Map<string, string>();
  let writable = true;
  function openStore() {
    return createGuestDraftStore(async scope => ({
      async getItem() { return data.get(scope) ?? null; },
      async setItem(_key, value) {
        if (!writable) throw new Error("storage unavailable");
        data.set(scope, value);
      },
      async removeItem() { data.delete(scope); },
    }));
  }
  return { data, openStore, setWritable(value: boolean) { writable = value; } };
}

test("입력 중인 제목과 등급이 비어도 재실행 후 가장 최근의 초안만 이어서 편집한다", async () => {
  const device = createDevice();
  const store = device.openStore();
  const first = store.write(testScope, { ...draft, title: "이전" });
  const next = store.write(testScope, draft);
  const restored = store.read(testScope);
  await Promise.all([first, next]);
  assert.deepEqual(await restored, draft);
  assert.deepEqual(await device.openStore().read(testScope), draft);
});

test("기기, 서비스 출처, 프로젝트, 익명 세션이 다르면 이전 초안을 읽지 않는다", async () => {
  const store = createDevice().openStore();
  await store.write(testScope, draft);
  assert.equal(await createDevice().openStore().read(testScope), null);
  for (const scope of [
    guestDraftScope("https://other.example", "project", "anonymous-1"),
    guestDraftScope("https://app.example", "other", "anonymous-1"),
    guestDraftScope("https://app.example", "project", "anonymous-2"),
    guestDraftScope("https://app.example", "project", undefined),
  ]) {
    assert.equal(await store.read(scope), null);
  }
});

test("저장이 지연되어도 사용자가 삭제한 초안을 되살리지 않는다", async () => {
  const device = createDevice();
  const store = device.openStore();
  await Promise.all([store.write(testScope, draft), store.discard(testScope)]);
  assert.equal(await device.openStore().read(testScope), null);
});

test("잘못된 등급과 중복 영화가 있는 초안은 읽기를 거절하고 원문을 건드리지 않는다", async () => {
  const device = createDevice();
  const store = device.openStore();
  for (const invalid of [
    "{", "null", JSON.stringify({ ...draft, ranks: [] }),
    JSON.stringify({ ...draft, items: [...draft.items, ...draft.items] }),
    JSON.stringify({ ...draft, items: [{ ...draft.items[0], rankId: "B" }] }),
    JSON.stringify({ ...draft, items: [{ ...draft.items[0], movie: { id: "1" } }] }),
  ]) {
    device.data.set(testScope, invalid);
    await assert.rejects(store.read(testScope));
    assert.equal(device.data.get(testScope), invalid);
  }
  await store.discard(testScope);
  assert.equal(await store.read(testScope), null);
});

test("저장 실패 뒤 이전 초안을 유지하고 다시 보관할 수 있다", async () => {
  const device = createDevice();
  const store = device.openStore();
  await store.write(testScope, draft);
  device.setWritable(false);
  await assert.rejects(store.write(testScope, { ...draft, title: "새 제목" }));
  assert.deepEqual(await store.read(testScope), draft);
  device.setWritable(true);
  await store.write(testScope, { ...draft, title: "새 제목" });
  assert.equal((await store.read(testScope))?.title, "새 제목");
});
