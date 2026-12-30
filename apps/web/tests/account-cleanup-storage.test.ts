import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { createCleanupDatabase } from "./cleanup-database";
import { deleteAccountAvatars, previewAccountAvatars } from "../src/server/account-cleanup/storage";

const accountId = "b9e6c7b5-c686-46a5-9d3a-3f06f3d6a42d";
const otherAccountId = "b9e6c7b5-c686-46a5-9d3a-3f06f3d6a42e";
const bucket = "profile-avatars";
const storageUrl = "https://account-cleanup.invalid";
const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const originalKey = process.env.SUPABASE_SECRET_KEY;

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = storageUrl;
  process.env.SUPABASE_SECRET_KEY = "test-admin-key";
});

afterEach(() => {
  mock.restoreAll();
  if (originalUrl === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
  }
  if (originalKey === undefined) {
    delete process.env.SUPABASE_SECRET_KEY;
  } else {
    process.env.SUPABASE_SECRET_KEY = originalKey;
  }
});

function mockAvatarStorage(avatarCount: number, allowedFolders = [accountId]) {
  const otherAvatar = `${otherAccountId}/a.webp`;
  const objects = new Set([otherAvatar]);
  for (let index = 0; index < avatarCount; index++) {
    objects.add(`${accountId}/${index.toString(16)}.webp`);
  }
  const deleteBatches: string[][] = [];
  const failures = { missingBucket: false, listDenied: false, deleteBatch: 0, keepFiles: false };
  mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    assert.equal(url.origin, storageUrl);

    if (url.pathname === `/storage/v1/bucket/${bucket}` && request.method === "GET") {
      if (failures.missingBucket) {
        return Response.json({ message: "Bucket not found" }, { status: 404 });
      }
      return Response.json({ id: bucket });
    }
    if (url.pathname === `/storage/v1/object/list/${bucket}` && request.method === "POST") {
      const { prefix, limit, offset } = await request.json();
      assert.ok(allowedFolders.includes(prefix));
      if (failures.listDenied) {
        return Response.json({ message: "Forbidden" }, { status: 403 });
      }
      const page = [...objects]
        .filter(path => path.startsWith(`${prefix}/`))
        .sort()
        .slice(offset, offset + limit);
      return Response.json(page.map(path => ({ id: path, name: path.slice(prefix.length + 1) })));
    }
    if (url.pathname === `/storage/v1/object/${bucket}` && request.method === "DELETE") {
      const { prefixes }: { prefixes: string[] } = await request.json();
      deleteBatches.push(prefixes);
      if (deleteBatches.length === failures.deleteBatch) {
        return Response.json({ message: "Forbidden" }, { status: 403 });
      }
      for (const path of prefixes) {
        assert.ok(allowedFolders.some(folder => path.startsWith(folder + "/")));
        if (!failures.keepFiles) {
          objects.delete(path);
        }
      }
      return Response.json([]);
    }
    throw new Error(`Unexpected storage request ${request.method} ${url.pathname}`);
  });
  return { objects, otherAvatar, deleteBatches, failures };
}

test("미리보기와 재시도는 계정 폴더의 여러 페이지를 처리하고 다른 계정 사진을 보존한다", async t => {
  const { pool } = await createCleanupDatabase(t);
  const storage = mockAvatarStorage(215);
  assert.equal(await previewAccountAvatars(accountId.toUpperCase(), pool), 215);
  assert.equal(storage.deleteBatches.length, 0);

  storage.failures.deleteBatch = 2;
  await assert.rejects(deleteAccountAvatars(accountId, pool), /사진 삭제에 실패/);
  assert.equal(await previewAccountAvatars(accountId, pool), 115);
  assert.equal(await deleteAccountAvatars(accountId, pool), 115);
  assert.equal(await deleteAccountAvatars(accountId, pool), 0);
  assert.deepEqual([...storage.objects], [storage.otherAvatar]);
  assert.deepEqual(storage.deleteBatches.map(batch => batch.length), [100, 100, 100, 15]);
});

test("버킷·목록 접근 실패와 삭제 요청 후 남은 사진은 완료로 처리하지 않는다", async t => {
  const { pool } = await createCleanupDatabase(t);
  const storage = mockAvatarStorage(1);
  storage.failures.missingBucket = true;
  await assert.rejects(deleteAccountAvatars(accountId, pool), /버킷과 관리자 접근/);
  storage.failures.missingBucket = false;
  storage.failures.listDenied = true;
  await assert.rejects(previewAccountAvatars(accountId, pool), /목록을 조회하지 못/);
  assert.equal(storage.deleteBatches.length, 0);
  storage.failures.listDenied = false;
  storage.failures.keepFiles = true;
  await assert.rejects(deleteAccountAvatars(accountId, pool), /폴더가 비었는지/);
});

test("잘못된 계정 ID와 계정 폴더를 벗어나는 파일명으로 삭제를 요청할 수 없다", async t => {
  const { pool } = await createCleanupDatabase(t);
  const storage = mockAvatarStorage(1);
  await assert.rejects(deleteAccountAvatars("../", pool));
  storage.objects.add(`${accountId}/../${otherAccountId}/a.webp`);
  await assert.rejects(deleteAccountAvatars(accountId, pool), /예상하지 않은 경로/);
  assert.equal(storage.deleteBatches.length, 0);
  assert.ok(storage.objects.has(storage.otherAvatar));
});

test("병합 전 ID를 정리할 때는 사진을 지키고 현 소유자 탈퇴 시 두 폴더를 함께 정리한다", async t => {
  const { pool, db } = await createCleanupDatabase(t);
  const { objects } = mockAvatarStorage(2, [accountId, otherAccountId]);
  await db.query("INSERT INTO moviemo.merged_avatar_folders (source_id, owner_id) VALUES ($1, $2)", [otherAccountId, accountId]);
  assert.equal(await deleteAccountAvatars(otherAccountId, pool), 0);
  assert.equal(objects.size, 3);
  assert.equal(await previewAccountAvatars(accountId, pool), 3);
  assert.equal(await deleteAccountAvatars(accountId, pool), 3);
  assert.equal(objects.size, 0);
  assert.deepEqual((await db.query("SELECT * FROM moviemo.merged_avatar_folders")).rows, []);
});
