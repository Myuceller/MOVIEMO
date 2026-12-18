import assert from "node:assert/strict";
import { test } from "node:test";
import { GroupVoteQueue } from "../src/lib/group-vote-queue";

test("빠른 투표 변경을 순서대로 저장하고 마지막 요청이 끝난 뒤 갱신한다", async () => {
  const queue = new GroupVoteQueue();
  const savedVotes: (string | null)[] = [];
  let finishFirstVote: () => void = () => {};
  const firstVote = new Promise<void>((resolve) => { finishFirstVote = resolve; });
  let refreshCount = 0;
  const options = {
    groupId: "group",
    initialShareId: null,
    saveVote: async (shareId: string | null) => {
      savedVotes.push(shareId);
      if (shareId === "first") await firstVote;
    },
    onFailure: () => assert.fail("저장에 실패하면 안 됩니다."),
    onSettled: () => { refreshCount += 1; },
  };
  void queue.enqueue({ ...options, shareId: "first" });
  const lastRequest = queue.enqueue({ ...options, shareId: "second" });
  await Promise.resolve();
  assert.deepEqual(savedVotes, ["first"]);
  assert.equal(queue.hasPendingVote("group"), true);
  finishFirstVote();
  await lastRequest;
  assert.deepEqual(savedVotes, ["first", "second"]);
  assert.equal(refreshCount, 1);
  assert.equal(queue.hasPendingVote("group"), false);
});

test("마지막 저장이 실패하면 마지막으로 저장된 투표를 복원한다", async () => {
  const queue = new GroupVoteQueue();
  let restoredVote: string | null | undefined;
  const options = {
    groupId: "group",
    initialShareId: null,
    saveVote: async (shareId: string | null) => {
      if (shareId === null) throw new Error("network failure");
    },
    onFailure: (confirmedShareId: string | null) => { restoredVote = confirmedShareId; },
    onSettled: () => {},
  };
  void queue.enqueue({ ...options, shareId: "first" });
  await queue.enqueue({ ...options, shareId: null });
  assert.equal(restoredVote, "first");
  assert.equal(queue.hasPendingVote("group"), false);
});
