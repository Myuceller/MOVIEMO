import assert from "node:assert/strict";
import { test } from "node:test";
import { getWorkspaceArchiveMode, openArchiveRevisionChannel } from "../src/lib/workspace-archive";

test("친구·그룹을 둘러보는 동안 개인 아카이브를 요청하지 않는다", () => {
  for (const hash of ["#friends", "#friends/groups", "#friends/groups/4d1f1d23-badc-42d9-9dbd-6a8c20a8239d/watched"]) {
    assert.equal(getWorkspaceArchiveMode(new URL(hash, "http://localhost/app")), "none");
  }
});

test("발견은 요약을, 컬렉션과 영화 기록 바로가기는 전체 기록을 사용한다", () => {
  for (const path of ["/app", "/app#discover"]) {
    assert.equal(getWorkspaceArchiveMode(new URL(path, "http://localhost")), "overview");
  }
  for (const path of ["/app#collection", "/app#diary", "/app#themes", "/app#print", "/app?movie=42#friends", "/app?movie=42&action=record#discover"]) {
    assert.equal(getWorkspaceArchiveMode(new URL(path, "http://localhost")), "full");
  }
});

test("다른 화면에서 저장하면 같은 계정의 홈만 새 기록 버전을 받는다", { timeout: 2000 }, async t => {
  const received: number[] = [];
  const { promise, resolve } = Promise.withResolvers<void>();
  const home = openArchiveRevisionChannel("guest", revision => {
    received.push(revision);
    if (revision === 4) resolve();
  });
  const editor = openArchiveRevisionChannel("guest", () => assert.fail("보낸 화면에는 재전송하지 않는다"));
  const other = openArchiveRevisionChannel("other", () => assert.fail("다른 사용자에게 보내지 않는다"));
  assert.ok(home && editor && other);
  t.after(() => {
    home.close();
    editor.close();
    other.close();
  });
  other.publish(1);
  editor.publish(-1);
  editor.publish(3);
  editor.publish(4);
  await promise;
  assert.deepEqual(received, [3, 4]);
});
