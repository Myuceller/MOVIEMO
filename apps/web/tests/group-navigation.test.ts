import assert from "node:assert/strict";
import { test } from "node:test";
import { formatGroupLocation, parseGroupLocation, formatProfileLocation, isFriendsLocation, parseProfileLocation } from "../src/lib/group-navigation";

const groupId = "4d1f1d23-badc-42d9-9dbd-6a8c20a8239d";

test("그룹 목록과 각 상세 탭의 주소를 복원한다", () => {
  assert.deepEqual(parseGroupLocation("#friends/groups"), { groupId: null, section: "polls" });
  for (const section of ["polls", "recommendation", "watched", "lists"] as const) {
    const location = { groupId, section };
    assert.deepEqual(parseGroupLocation(formatGroupLocation(location)), location);
  }
  assert.deepEqual(parseGroupLocation(`#friends/groups/${groupId}`), { groupId, section: "polls" });
  assert.deepEqual(parseGroupLocation(`#friends/groups/${groupId}/watchlist`), { groupId, section: "polls" });
});

test("잘못된 그룹 주소는 그룹 화면으로 해석하지 않는다", () => {
  for (const hash of ["#friends", "#friends/groups/bad-id", `#friends/groups/${groupId}/invalid`, `#friends/groups/${groupId}/watched/extra`]) {
    assert.equal(parseGroupLocation(hash), null);
  }
});

test("a friend's profile has its own address inside the friends tab", () => {
  const hash = formatProfileLocation("abc-123_X");
  assert.equal(hash, "#friends/user/abc-123_X");
  assert.equal(parseProfileLocation(hash), "abc-123_X");
  assert.equal(isFriendsLocation(hash), true);
});

test("addresses that are not a single valid profile id are not profiles", () => {
  for (const hash of ["#friends", "#friends/user", "#friends/user/", "#friends/user/a/b", "#friends/user/a b", "#friends/groups/user/abc", "#diary/user/abc"]) {
    assert.equal(parseProfileLocation(hash), null, hash);
  }
  assert.equal(isFriendsLocation("#friends/user/a/b"), false);
});
