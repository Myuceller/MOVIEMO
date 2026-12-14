import assert from "node:assert/strict";
import { test } from "node:test";
import { getWorkspaceArchiveMode } from "../src/lib/workspace-archive";

test("친구·그룹을 둘러보는 동안 개인 아카이브를 요청하지 않는다", () => {
  for (const hash of ["#friends", "#friends/groups", "#friends/groups/4d1f1d23-badc-42d9-9dbd-6a8c20a8239d/watched"]) {
    assert.equal(getWorkspaceArchiveMode(new URL(hash, "http://localhost/app")), "none");
  }
});

test("발견은 요약을, 컬렉션과 영화 기록 바로가기는 전체 기록을 사용한다", () => {
  for (const path of ["/app", "/app#discover"]) {
    assert.equal(getWorkspaceArchiveMode(new URL(path, "http://localhost")), "overview");
  }
  for (const path of ["/app#collection", "/app#diary", "/app#themes", "/app#print", "/app?movie=42#friends"]) {
    assert.equal(getWorkspaceArchiveMode(new URL(path, "http://localhost")), "full");
  }
});
