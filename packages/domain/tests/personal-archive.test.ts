import assert from "node:assert/strict";
import { test } from "node:test";
import { personalArchiveState } from "../src/personal-archive";

test("JSON 내보내기는 현재 사용자의 재관람과 0점을 보존하고 내부 백업 상태를 제외한다", () => {
  const viewing = {
    movieId: "film", createdAt: "2026-12-23T12:00:00Z", review: "기억할 문장", rating: 0,
    watchedOn: "2026-12-23", themes: {}, spoiler: true,
  };
  const source = {
    catalog: [], watchlist: ["wish"], backupTarget: "internal",
    logs: [{ ...viewing, id: "first" }, { ...viewing, id: "second", rating: null }],
  };
  const file = personalArchiveState("device", source);
  assert.deepEqual(file.watchlist, [{ movieId: "wish", userId: "device" }]);
  assert.equal(file.version, 1);
  assert.deepEqual(file.logs.map(log => [log.userId, log.id, log.rating]), [
    ["device", "first", 0], ["device", "second", null],
  ]);
  assert.equal("backupTarget" in file, false);
  assert.equal("userId" in source.logs[0], false);
});
