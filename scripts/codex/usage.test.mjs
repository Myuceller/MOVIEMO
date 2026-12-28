import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { recordRun, usageCommand } from "./usage.mjs";

function localDirectory(context) {
  const path = mkdtempSync(join(tmpdir(), "moviemo-usage-"));
  context.after(() => rmSync(path, { force: true, recursive: true }));
  return path;
}

test("리뷰는 입력과 출력만 더하고 같은 작업의 최근 두 건을 비교한다", context => {
  const directory = localDirectory(context);
  const usage = {
    input_tokens: 100, cached_input_tokens: 85, output_tokens: 18, reasoning_output_tokens: 8,
    privateText: "저장 금지",
  };
  recordRun("리뷰/스테이징", 5000, usage, directory);
  recordRun("리뷰/스테이징", 4100, usage, directory);
  recordRun("검사/group", 250, null, directory);
  recordRun("리뷰/스테이징", 3000, { input_tokens: 56, output_tokens: 9 }, directory);
  const report = usageCommand([], directory);
  assert.match(report, /4.10초 · 118토큰 .*중 캐시 85.* → 3.00초 · 65토큰/);
  assert.doesNotMatch(report, /5\.00초/);
  assert.match(report, /검사\/group  0.25초 · 모델 호출 없음/);
  assert.ok(!readFileSync(join(directory, "codex-usage.jsonl"), "utf8").includes("저장 금지"));
});

test("누락된 사용량과 실제 0토큰을 구분한다", context => {
  const directory = localDirectory(context);
  recordRun("리뷰/스테이징", 1000, { input_tokens: 1 }, directory);
  recordRun("리뷰/스테이징", 2000, { input_tokens: 0, output_tokens: 0 }, directory);
  assert.match(usageCommand([], directory), /토큰 미확인 → 2.00초 · 0토큰/);
});

test("일부 측정 기록이 손상돼도 원문 없이 정상 결과만 표시한다", context => {
  const directory = localDirectory(context);
  const file = join(directory, "codex-usage.jsonl");
  writeFileSync(file, "민감한 원문\n{}\n");
  recordRun("검사/backup", 120, null, directory);
  const report = usageCommand([], directory);
  assert.doesNotMatch(report, /민감한 원문/);
  assert.match(report, /2건을 건너/);
  assert.match(report, /검사\/backup  0.12초/);
  const warn = context.mock.method(console, "warn", () => {});
  assert.doesNotThrow(() => recordRun("검사/backup", 240, null, file));
  assert.match(warn.mock.calls[0].arguments[0], /저장하지 못했습니다/);
});

test("수동 측정은 다른 폴더와 독립적이고 중복 시작으로 기록을 덮어쓰지 않는다", context => {
  const first = localDirectory(context);
  const second = localDirectory(context);
  assert.throws(() => usageCommand(["start", "../x"], first), /사용법/);
  usageCommand(["start", "그룹"], first);
  assert.throws(() => usageCommand(["start", "다른작업"], first), /진행 중/);
  assert.throws(() => usageCommand(["stop"], second), /시작한 측정/);
  assert.match(usageCommand([], first), /측정 중 · 수동\/그룹/);
  assert.match(usageCommand(["stop"], first), /수동\/그룹 .*토큰 미확인/);
  assert.throws(() => usageCommand(["stop"], first), /시작한 측정/);
});
