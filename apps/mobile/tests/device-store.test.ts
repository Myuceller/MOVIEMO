import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArchiveLog, ArchiveMovie, ArchiveResponse } from "@moviemo/types";
import { createArchiveStore, type DeviceArchive } from "../src/archive/store";

const movie: ArchiveMovie = {
  id: "1", title: "여름 한 장면", originalTitle: "", year: 2025,
  description: "", poster: "/images/poster-placeholder.svg", genres: ["모험"],
  source: "tmdb", rating: 4.3, runtime: 105, director: "김감독", detailLoaded: true,
};
const firstLog: ArchiveLog = {
  id: "first", movieId: movie.id, rating: 0, themes: { visual: 4 }, spoiler: false,
  createdAt: "2026-12-01T00:00:00.000Z", watchedOn: "2026-12-01", review: "한여름의 빛",
};
const empty: ArchiveResponse = { archive: { catalog: [], logs: [], watchlist: [] }, revision: 0 };

async function unexpectedRequest(): Promise<never> {
  assert.fail("기기 기록을 서버에 보내면 안 돼요.");
}

function memoryDevice() {
  let stored = empty;
  return {
    async read() { return stored; },
    async write(next: ArchiveResponse) {
      if (next.revision !== stored.revision + 1) {
        throw Object.assign(new Error(), { code: "device_archive_conflict" });
      }
      stored = next;
    },
  };
}

test("계정 없이 기기에 찜과 관람 기록을 저장하고 재실행하면 수정한 감상과 재관람을 복원한다", async () => {
  const device = memoryDevice();
  const store = createArchiveStore(unexpectedRequest, undefined, device);
  assert.equal(await store.saveRecord(movie, firstLog), false);
  await store.refresh();
  assert.equal(await store.saveWatchlist(movie, true), true);
  assert.deepEqual((await device.read()).archive.watchlist, [movie.id]);
  assert.equal(await store.saveRecord(movie, { ...firstLog, review: " 한여름의 빛 " }), true);
  assert.deepEqual((await device.read()).archive, { catalog: [movie], watchlist: [], logs: [firstLog] });
  const edited = { ...firstLog, review: "두고두고 떠오르는 장면", spoiler: true };
  const rewatch = { ...firstLog, id: "second", rating: null, watchedOn: "" };
  assert.equal(await store.saveRecord(movie, edited, firstLog), true);
  assert.equal(await store.saveRecord(movie, rewatch), true);
  store.stop();

  const reopened = createArchiveStore(unexpectedRequest, undefined, device);
  await reopened.refresh();
  assert.deepEqual(reopened.getSnapshot().archive.logs, [edited, rewatch]);
  assert.equal(reopened.getSnapshot().revision, 4);
});

test("기기 찜을 해제하면 관람 기록이 없는 영화만 보관함에서 제거한다", async () => {
  const device = memoryDevice();
  const store = createArchiveStore(unexpectedRequest, undefined, device);
  await store.refresh();
  await store.saveRecord(movie, firstLog);
  const unseen = { ...movie, id: "2" };
  await store.saveWatchlist(movie, true);
  await store.saveWatchlist(unseen, true);
  await store.saveWatchlist(unseen, true);
  assert.deepEqual((await device.read()).archive.watchlist, [movie.id, unseen.id]);
  await store.saveWatchlist(movie, false);
  await store.saveWatchlist(unseen, false);
  assert.deepEqual((await device.read()).archive, { catalog: [movie], watchlist: [], logs: [firstLog] });
});

test("다른 작업이 저장한 기록을 오래된 버전이나 수정 전 초안으로 덮어쓰지 않는다", async () => {
  const device = memoryDevice();
  const store = createArchiveStore(unexpectedRequest, undefined, device);
  await store.refresh();
  await store.saveRecord(movie, firstLog);
  const changed = { ...firstLog, rating: 4.5 };
  const latest = { archive: { catalog: [movie], logs: [changed], watchlist: [] }, revision: 2 };
  await device.write(latest);
  assert.equal(await store.saveWatchlist(movie, true), false);
  assert.match(store.getSnapshot().error ?? "", /새로고침/);
  assert.deepEqual(store.getSnapshot().archive.logs, [firstLog]);
  await store.refresh();
  assert.equal(await store.saveRecord(movie, { ...firstLog, rating: 3 }, firstLog), false);
  assert.equal(await store.saveRecord({ ...movie, id: "2" }, { ...changed, movieId: "2" }, changed), false);
  assert.deepEqual(await device.read(), latest);
});

test("복원 실패는 빈 기록으로 처리하지 않고 저장 실패나 백업 대기 중에는 이전 기록을 유지한다", async () => {
  const device = memoryDevice();
  const store = createArchiveStore(unexpectedRequest, undefined, device);
  const read = device.read;
  device.read = async () => { throw new Error("locked"); };
  await store.refresh();
  assert.match(store.getSnapshot().error ?? "", /기기 기록/);
  assert.equal(await store.saveRecord(movie, firstLog), false);
  device.read = read;
  await store.refresh();
  device.write = async () => { throw new Error("disk full"); };
  assert.equal(await store.saveRecord(movie, firstLog), false);
  assert.match(store.getSnapshot().error ?? "", /저장 공간/);
  device.write = async () => { throw Object.assign(new Error(), { code: "device_backup_pending" }); };
  assert.equal(await store.saveRecord(movie, firstLog), false);
  assert.match(store.getSnapshot().error ?? "", /같은 계정/);
  assert.equal(store.getSnapshot().revision, 0);
  assert.deepEqual(store.getSnapshot().archive, empty.archive);
});

test("기기 저장 완료 전에는 화면에 반영하지 않고 중복 저장과 중단 후 늦은 응답을 차단한다", async () => {
  const pending = Promise.withResolvers<void>();
  let writes = 0;
  const device: DeviceArchive = {
    async read() { return empty; },
    async write() {
      writes++;
      await pending.promise;
    },
  };
  const store = createArchiveStore(unexpectedRequest, undefined, device);
  await store.refresh();
  const saving = store.saveRecord(movie, firstLog);
  assert.equal(store.getSnapshot().saving, true);
  assert.deepEqual(store.getSnapshot().archive, empty.archive);
  assert.equal(await store.saveRecord(movie, firstLog), false);
  store.stop();
  assert.equal(store.isActive(), false);
  assert.equal(await store.saveWatchlist(movie, true), false);
  pending.resolve();
  assert.equal(await saving, false);
  assert.equal(writes, 1);
  assert.equal(store.getSnapshot().revision, 0);
});

test("화면이 다시 열리면 토큰 없이 기기 저장소를 다시 읽고 이전 읽기 응답은 무시한다", async t => {
  const request = t.mock.fn(unexpectedRequest);
  const device = memoryDevice();
  const pending = Promise.withResolvers<ArchiveResponse>();
  const read = device.read;
  device.read = () => pending.promise;
  const store = createArchiveStore(request, undefined, device);
  const stale = store.refresh();
  store.stop();
  device.read = read;
  store.setAccessToken(undefined);
  pending.resolve({ archive: { catalog: [movie], logs: [firstLog], watchlist: [] }, revision: 5 });
  await stale;
  assert.equal(store.isActive(), true);
  assert.equal(store.getSnapshot().revision, 0);
  assert.deepEqual(store.getSnapshot().archive, empty.archive);
  store.setAccessToken("unrelated-token");
  await store.refresh();
  assert.equal(await store.saveRecord(movie, firstLog), true);
  assert.equal((await device.read()).revision, 1);
  assert.equal(request.mock.callCount(), 0);
});
