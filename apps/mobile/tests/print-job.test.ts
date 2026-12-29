import assert from "node:assert/strict";
import { test } from "node:test";
import { initialPrintJob, printDurationMs, updatePrintJob } from "../src/print-job";

test("포스터 준비를 기다리는 동안 재시작과 중복 완료를 막고 완료 뒤에만 다시 출력한다", () => {
  const started = updatePrintJob(initialPrintJob, { type: "start" });
  assert.equal(started.status, "printing");
  assert.equal(updatePrintJob(started, { type: "start" }), started);
  const completion = { type: "complete", id: started.id } as const;
  const done = updatePrintJob(started, completion);
  assert.equal(done.status, "done");
  assert.equal(updatePrintJob(done, completion), done);
  const next = updatePrintJob(done, { type: "start" });
  assert.equal(next.id, started.id + 1);
  assert.equal(updatePrintJob(next, completion), next);
});

test("설정 변경 후 이전 완료 신호를 무시하고 동작 줄이기에서는 연출을 짧게 한다", () => {
  const started = updatePrintJob(initialPrintJob, { type: "start" });
  const idle = updatePrintJob(started, { type: "reset" });
  assert.equal(idle.status, "idle");
  assert.equal(updatePrintJob(idle, { type: "complete", id: started.id }), idle);
  assert.equal(printDurationMs(false), 2900);
  assert.equal(printDurationMs(true), 60);
});
