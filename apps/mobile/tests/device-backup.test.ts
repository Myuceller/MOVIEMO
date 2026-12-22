import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { ArchiveLog, ArchiveMovie, ArchiveResponse } from "@moviemo/types";
import { createDeviceArchive, hasDeviceRecords } from "../src/archive/device-archive";

const origin = "https://app.example";
const target = { project: "https://movie.example", userId: "member", accessToken: "test-token" };
const movie: ArchiveMovie = {
  id: "1", title: "달빛", originalTitle: "", year: 2026, description: "", genres: ["드라마"],
  source: "tmdb", poster: "/images/poster-placeholder.svg", rating: 3.7,
  director: "김감독", runtime: 95, detailLoaded: true,
};
const commonWish = { ...movie, id: "2", title: "푸른 밤" };
const newWish = { ...movie, id: "3", title: "별의 시간" };
const original: ArchiveLog = {
  id: "first", movieId: movie.id, rating: 0, review: "첫 감상", spoiler: false, themes: {},
  watchedOn: "2026-09-01", createdAt: "2026-09-01T00:00:00.000Z",
};
const rewatch: ArchiveLog = {
  ...original, id: "second", rating: null, review: "다시 보니", themes: { visual: 4.5 },
  watchedOn: "2026-12-01", createdAt: "2026-12-01T00:00:00.000Z",
};
const existing: ArchiveResponse = {
  revision: 7,
  archive: { catalog: [movie, commonWish], logs: [original], watchlist: [commonWish.id] },
};
const deviceRecords: ArchiveResponse = {
  revision: 1,
  archive: {
    catalog: [{ ...movie, title: "다른 제목" }, commonWish, newWish],
    logs: [rewatch],
    watchlist: [commonWish.id, newWish.id],
  },
};
const combined: ArchiveResponse = {
  revision: 8,
  archive: {
    catalog: [movie, commonWish, newWish],
    logs: [original, rewatch],
    watchlist: [commonWish.id, newWish.id],
  },
};

function fixture(t: TestContext) {
  const files = new Map<string, string>();
  const storage = {
    async getItem(key: string) { return files.get(key) ?? null; },
    async setItem(key: string, value: string) { files.set(key, value); },
    async removeItem(key: string) { files.delete(key); },
  };
  const restart = () => createDeviceArchive(origin, async () => storage);
  const server = {
    snapshot: existing,
    async read() { return Response.json(server.snapshot); },
    async save(body: ArchiveResponse) {
      assert.equal(body.revision, server.snapshot.revision);
      server.snapshot = { archive: body.archive, revision: body.revision + 1 };
      return Response.json(server.snapshot);
    },
  };
  const methods: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const request = new Request(url, init);
    methods.push(request.method);
    assert.equal(url, origin + "/api/archive");
    assert.equal(request.headers.get("authorization"), "Bearer " + target.accessToken);
    if (request.method === "GET") return server.read();
    assert.equal(request.method, "PUT");
    return server.save(await request.json());
  });
  const activate = t.mock.fn(async () => {});
  return { files, restart, device: restart(), activate, server, methods };
}

test("기기 기록이 비어 있으면 계정 보관함을 변경하지 않고 연결한다", async t => {
  const { device, activate, methods } = fixture(t);
  assert.equal(hasDeviceRecords(await device.read()), false);
  await device.connect(target, 0, activate);
  assert.equal(activate.mock.callCount(), 1);
  assert.deepEqual(methods, []);
});

test("서버의 영화 정보와 첫 감상은 유지하고 재관람과 새로운 찜만 추가한 뒤 계정을 활성화한다", async t => {
  const { device, server, methods, files, restart } = fixture(t);
  await device.write(deviceRecords);
  const activate = t.mock.fn(async () => {
    assert.deepEqual(server.snapshot, combined);
    assert.equal(files.size, 1);
  });
  await device.connect(target, 1, activate);
  assert.deepEqual(methods, ["GET", "PUT"]);
  assert.equal(activate.mock.callCount(), 1);
  assert.equal(files.size, 0);
  assert.equal(hasDeviceRecords(await restart().read()), false);
});

test("승인한 이후 다른 저장이 먼저 완료되면 오래된 버전으로 백업하거나 덮어쓰지 않는다", async t => {
  const { device, activate, methods } = fixture(t);
  await device.write(deviceRecords);
  const latest = { ...deviceRecords, revision: 2 };
  const saving = device.write(latest);
  const connecting = device.connect(target, 1, activate);
  await saving;
  await assert.rejects(connecting, { code: "device_archive_conflict" });
  await assert.rejects(device.write(latest), { code: "device_archive_conflict" });
  assert.deepEqual(await device.read(), latest);
  assert.deepEqual(methods, []);
  assert.equal(activate.mock.callCount(), 0);
});

test("같은 관람 ID에 서로 다른 감상이 있으면 양쪽 기록을 변경하지 않는다", async t => {
  const { device, activate, server, methods } = fixture(t);
  const conflict = { ...rewatch, review: "서버에서 고친 감상" };
  server.snapshot = { ...existing, archive: { ...existing.archive, logs: [conflict] } };
  await device.write(deviceRecords);
  await assert.rejects(device.connect(target, 1, activate), { code: "backup_log_conflict" });
  assert.deepEqual(methods, ["GET"]);
  assert.deepEqual(await device.read(), deviceRecords);
  assert.equal(activate.mock.callCount(), 0);
});

test("조회 취소나 서버 버전 충돌로 저장하지 못한 경우 기기 기록을 계속 편집할 수 있다", async t => {
  const { device, server, methods, activate } = fixture(t);
  await device.write(deviceRecords);
  const read = server.read;
  server.read = async () => { throw new DOMException("취소", "AbortError"); };
  await assert.rejects(device.connect(target, 1, activate), { name: "AbortError" });
  assert.deepEqual(await device.read(), deviceRecords);
  server.read = read;
  server.save = async () => Response.json({ error: { code: "ARCHIVE_CONFLICT" } }, { status: 409 });
  await assert.rejects(device.connect(target, 1, activate), { code: "ARCHIVE_CONFLICT" });
  assert.deepEqual(await device.read(), deviceRecords);
  await device.write({ ...deviceRecords, revision: 2 });
  assert.deepEqual(methods, ["GET", "GET", "PUT"]);
  assert.equal(activate.mock.callCount(), 0);
});

test("서버 저장 직후 응답이 끊기면 재실행해도 같은 계정으로만 확인하고 재전송하지 않는다", async t => {
  const { device, activate, server, methods, restart, files } = fixture(t);
  await device.write(deviceRecords);
  const save = server.save;
  server.save = async body => {
    await save(body);
    throw new Error("응답 유실");
  };
  await assert.rejects(device.connect(target, 1, activate), { code: "backup_unconfirmed" });
  assert.deepEqual(server.snapshot, combined);
  assert.ok([...files.values()].every(value => !value.includes(target.accessToken)));
  const reopened = restart();
  assert.deepEqual((await reopened.read()).archive, deviceRecords.archive);
  await assert.rejects(reopened.write({ ...deviceRecords, revision: 2 }), { code: "device_backup_pending" });
  for (const other of [{ ...target, userId: "other" }, { ...target, project: "https://other.example" }]) {
    await assert.rejects(reopened.connect(other, 1, activate), { code: "backup_target_changed" });
  }
  assert.equal(activate.mock.callCount(), 0);
  assert.deepEqual(methods, ["GET", "PUT"]);
  await reopened.connect(target, 1, activate);
  assert.deepEqual(methods, ["GET", "PUT", "GET"]);
  assert.equal(activate.mock.callCount(), 1);
  assert.equal(files.size, 0);
});

test("성공 응답에 기록이 누락되거나 버전이 다르면 세션 전환과 기기 원본 삭제를 보류한다", async t => {
  const { device, server, activate } = fixture(t);
  await device.write(deviceRecords);
  for (const reply of [{ ...existing, revision: 8 }, { ...combined, revision: 9 }]) {
    server.save = async () => Response.json(reply);
    await assert.rejects(device.connect(target, 1, activate), { code: "backup_unconfirmed" });
    assert.deepEqual((await device.read()).archive, deviceRecords.archive);
  }
  assert.equal(activate.mock.callCount(), 0);
});

test("백업 확인 후 계정 전환에 실패해도 재실행 후 원본을 다시 확인할 수 있다", async t => {
  const { device, restart, activate, methods } = fixture(t);
  await device.write(deviceRecords);
  async function failActivation() {
    throw new Error("세션 저장 실패");
  }
  await assert.rejects(device.connect(target, 1, failActivation), /세션 저장 실패/);
  const reopened = restart();
  assert.deepEqual((await reopened.read()).archive, deviceRecords.archive);
  await reopened.connect(target, 1, activate);
  assert.deepEqual(methods, ["GET", "PUT", "GET"]);
  assert.equal(activate.mock.callCount(), 1);
});

test("기기 기록이나 백업 대상이 손상되면 원본을 덮어쓰거나 서버에 전송하지 않는다", async t => {
  const { device, activate, methods, files } = fixture(t);
  await device.write(deviceRecords);
  const [key] = files.keys();
  const { archive, revision } = deviceRecords;
  for (const damaged of [
    '{"archive":',
    JSON.stringify({ ...deviceRecords, backupTarget: "[]" }),
    JSON.stringify({ ...deviceRecords, backupTarget: "" }),
    JSON.stringify({ archive: { ...archive, watchlist: [newWish.id, newWish.id] }, revision }),
    JSON.stringify({ archive: { ...archive, logs: [{ ...rewatch, review: 42 }] }, revision }),
    JSON.stringify({ archive: { ...archive, logs: [rewatch, rewatch] }, revision }),
    JSON.stringify({ archive: { ...archive, catalog: [movie] }, revision }),
  ]) {
    files.set(key, damaged);
    await assert.rejects(device.read());
    await assert.rejects(device.write({ ...deviceRecords, revision: 2 }));
    await assert.rejects(device.connect(target, revision, activate));
    assert.equal(files.get(key), damaged);
  }
  assert.deepEqual(methods, []);
  assert.equal(activate.mock.callCount(), 0);
});
