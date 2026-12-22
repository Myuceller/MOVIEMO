import assert from "node:assert/strict";
import { test } from "node:test";
import { describeWatchers, formatWatchedDate } from "../src/lib/group-watchers";
import { groupActionSchema } from "../src/server/groups/schema";

const members = [{ id: "a", name: "가암자" }, { id: "b", name: "고구마" }];

test("watchers read as names, as everyone, or as not recorded yet", () => {
  assert.equal(describeWatchers([], members), "함께 본 사람 미등록");
  assert.equal(describeWatchers([members[1]], members), "고구마");
  assert.equal(describeWatchers(members, members), "모두 함께");
  assert.equal(describeWatchers([members[0]], [members[0]]), "가암자");
  assert.equal(describeWatchers([members[0], { id: "c", name: "민트" }], members), "가암자, 민트");
});

test("the year appears only for films watched in another year", () => {
  const now = new Date(2026, 11, 20);
  assert.equal(formatWatchedDate(new Date(2026, 11, 14, 12).toISOString(), now), "12월 14일");
  assert.equal(formatWatchedDate(new Date(2025, 0, 3, 12).toISOString(), now), "2025년 1월 3일");
});

test("본인 제외 요청에는 다른 사람의 ID나 변경할 명단을 지정할 수 없다", () => {
  const action = {
    action: "removeSelfFromWatchers",
    groupId: "10000000-0000-4000-8000-000000000001",
    shareId: "20000000-0000-4000-8000-000000000002",
  };
  assert.deepEqual(groupActionSchema.parse(action), action);
  assert.equal(groupActionSchema.safeParse({ ...action, userId: "other" }).success, false);
  assert.equal(groupActionSchema.safeParse({ ...action, watcherIds: [] }).success, false);
});

test("작성자가 명단을 바꿀 때 편집 시작 당시의 명단도 필요하다", () => {
  const edit = {
    action: "setShareWatchers",
    groupId: "10000000-0000-4000-8000-000000000001",
    shareId: "20000000-0000-4000-8000-000000000002",
    watcherIds: ["owner"],
  };
  assert.equal(groupActionSchema.safeParse(edit).success, false);
  assert.equal(groupActionSchema.safeParse({ ...edit, expectedWatcherIds: [] }).success, true);
  assert.equal(groupActionSchema.safeParse({ ...edit, expectedWatcherIds: ["a", "a"] }).success, false);
});
