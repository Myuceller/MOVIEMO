import assert from "node:assert/strict";
import { test } from "node:test";
import { createGuestDraftStore, guestDraftScope, memberTransferScope } from "../src/list-guest-store";
import type { BoardDraft } from "../src/list-model";

const testScope = guestDraftScope("https://app.example", "project", "anonymous-1");
const ownerScope = memberTransferScope("https://app.example", "project", "member-1");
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
  let blockedScope: string | undefined;
  function openStore() {
    return createGuestDraftStore(async scope => ({
      async getItem() { return data.get(scope) ?? null; },
      async setItem(_key, value) {
        if (!writable && (!blockedScope || scope === blockedScope)) throw new Error("storage unavailable");
        data.set(scope, value);
      },
      async removeItem() { data.delete(scope); },
    }));
  }
  function setWritable(value: boolean, scope?: string) {
    writable = value;
    blockedScope = scope;
  }
  return { data, openStore, setWritable };
}

test("로그인 전 원본은 계정 연결과 재시작을 견디고 저장 성공이나 명시적 삭제 후에만 사라진다", async () => {
  const device = createDevice();
  const store = device.openStore();
  const transfer = { scope: testScope, transferId: "draft-one" };
  await store.write(testScope, draft, transfer.transferId);
  await store.link(ownerScope, transfer);
  const restored = device.openStore();
  assert.equal(await restored.read(testScope), null);
  assert.ok(device.data.has(testScope));
  assert.deepEqual(await restored.recover(ownerScope), [{ transfer, draft }]);
  const otherScope = memberTransferScope("https://app.example", "project", "member-2");
  assert.deepEqual(await restored.recover(otherScope), []);
  await assert.rejects(restored.link(otherScope, transfer));
  await restored.complete(otherScope, transfer);
  assert.deepEqual(await restored.recover(ownerScope), [{ transfer, draft }]);
  await restored.complete(ownerScope, transfer);
  assert.equal(device.data.has(testScope), false);
  assert.deepEqual(await store.recover(ownerScope), []);
});

test("이전 초안의 저장 응답을 늦게 받아도 같은 기기에서 새로 작성한 초안을 지우거나 복원하지 않는다", async () => {
  const store = createDevice().openStore();
  const first = { scope: testScope, transferId: "first" };
  const second = { scope: testScope, transferId: "second" };
  const updated = { ...draft, title: "새 초안" };
  await store.write(testScope, draft, first.transferId);
  await store.link(ownerScope, first);
  await store.write(testScope, updated, second.transferId);
  assert.deepEqual(await store.recover(ownerScope), [{ transfer: first, draft }]);
  assert.deepEqual(await store.read(testScope), updated);
  await store.link(ownerScope, second);
  await store.link(ownerScope, second);
  assert.equal((await store.recover(ownerScope)).length, 2);
  await store.complete(ownerScope, first);
  assert.deepEqual(await store.recover(ownerScope), [{ transfer: second, draft: updated }]);
});

test("인계 저장 실패 시 비회원 원본이 남아 재시도할 수 있다", async () => {
  const device = createDevice();
  const store = device.openStore();
  const transfer = { scope: testScope, transferId: "retry" };
  await store.write(testScope, draft, transfer.transferId);
  device.setWritable(false);
  await assert.rejects(store.link(ownerScope, transfer));
  assert.deepEqual(await store.read(testScope), draft);
  device.setWritable(true);
  await store.link(ownerScope, transfer);
  assert.deepEqual(await store.recover(ownerScope), [{ draft, transfer }]);
});

test("계정 복사 후 원본 표시만 실패하면 재시도할 때 원본을 숨기고 복사본을 중복으로 만들지 않는다", async () => {
  const device = createDevice();
  const store = device.openStore();
  const transfer = { scope: testScope, transferId: "partial" };
  await store.write(testScope, draft, transfer.transferId);
  device.setWritable(false, testScope);
  await assert.rejects(store.link(ownerScope, transfer));
  assert.deepEqual(await store.recover(ownerScope), [{ draft, transfer }]);
  device.setWritable(true);
  await store.link(ownerScope, transfer);
  assert.equal(await store.read(testScope), null);
  assert.deepEqual(await store.recover(ownerScope), [{ draft, transfer }]);
});

test("서로 다른 익명 세션의 인계 ID가 같아도 저장한 쪽만 정리한다", async () => {
  const store = createDevice().openStore();
  const first = { scope: testScope, transferId: "same-id" };
  const secondScope = guestDraftScope("https://app.example", "project", "anonymous-2");
  const second = { scope: secondScope, transferId: first.transferId };
  const updated = { ...draft, title: "두 번째 세션" };
  await store.write(first.scope, draft, first.transferId);
  await store.link(ownerScope, first);
  await store.write(second.scope, updated, second.transferId);
  await store.link(ownerScope, second);
  await store.complete(ownerScope, first);
  assert.deepEqual(await store.recover(ownerScope), [{ transfer: second, draft: updated }]);
});

test("인계 중 기기 저장에 실패했더라도 서버 저장을 마치면 같은 초안만 정리한다", async () => {
  const device = createDevice();
  const store = device.openStore();
  const transfer = { scope: testScope, transferId: "failed" };
  await store.write(testScope, draft, transfer.transferId);
  device.setWritable(false);
  await assert.rejects(store.link(ownerScope, transfer));
  device.setWritable(true);
  await store.complete(ownerScope, transfer);
  assert.equal(await store.read(testScope), null);
});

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

test("게스트 초안은 계정 보관에 실패하면 기기에 남고 재시도와 재시작 후 한 번만 보인다", async () => {
  const device = createDevice();
  const transfer = { scope: testScope, transferId: "draft-move" };
  const move = (id: string) => device.openStore().moveToAccount("https://app.example", "project", "anonymous-1", id);
  await device.openStore().write(testScope, draft, transfer.transferId);
  device.setWritable(false, ownerScope);
  await assert.rejects(move("member-1"), /storage unavailable/);
  assert.deepEqual(await device.openStore().read(testScope), draft);
  device.setWritable(true);
  await move("anonymous-1");
  const guestScope = memberTransferScope("https://app.example", "project", "anonymous-1");
  assert.deepEqual(await device.openStore().recover(guestScope), [{ draft, transfer }]);
  await move("member-1");
  await move("member-1");
  assert.deepEqual(await device.openStore().recover(ownerScope), [{ draft, transfer }]);
  assert.deepEqual(await device.openStore().recover(guestScope), []);
  assert.deepEqual(await device.openStore().recover(memberTransferScope("https://app.example", "project", "member-2")), []);
});
