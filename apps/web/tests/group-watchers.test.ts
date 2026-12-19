import assert from "node:assert/strict";
import { test } from "node:test";
import { describeWatchers, formatWatchedDate } from "../src/lib/group-watchers";

const members = [{ id: "a", name: "가암자" }, { id: "b", name: "고구마" }];

test("watchers read as names, as everyone, or as not recorded yet", () => {
  assert.equal(describeWatchers([], members), "누구랑 봤는지 남기기");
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
