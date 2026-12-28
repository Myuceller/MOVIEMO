import assert from "node:assert/strict";
import { test } from "node:test";
import { parseReview, runReview } from "./review.mjs";

const flags = "--sandbox --ephemeral --json --ignore-user-config --no-read-memories --no-subagents --web-search";
const help = { status: 0, stdout: flags };

function gitFixture(args) {
  if (args[0] === "merge-base") {
    assert.deepEqual(args.slice(1), ["origin/dev", "HEAD"]);
    return "abc123";
  }
  if (args[0] === "ls-files") {
    return "a\0b\0";
  }
  assert.equal(args[0], "diff");
  return "1 file changed";
}

test("미리보기, 잘못된 옵션, 빈 변경에서는 모델을 실행하지 않는다", () => {
  function helpOnly(binary, args) {
    assert.deepEqual(args, ["exec", "--help"]);
    return help;
  }
  const preview = runReview([], helpOnly, gitFixture);
  assert.match(preview.message, /미추적 파일 2개 제외/);
  assert.match(preview.message, /모델 호출 없음/);
  assert.equal(preview.task, undefined);
  assert.throws(() => runReview(["--push"], helpOnly, gitFixture), /사용법/);
  const empty = runReview(["--run", "--staged"], helpOnly, () => "");
  assert.match(empty.message, /검토할 변경이 없습니다/);
  assert.equal(empty.task, undefined);
});

test("낡은 CLI를 건너뛰고 스테이징 범위만 읽기 전용으로 요청한다", () => {
  const output = [
    { type: "item.completed", item: { type: "command_execution", text: "내부 명령 출력" } },
    { type: "item.completed", item: { type: "agent_message", text: "검토 완료" } },
    { type: "turn.completed", usage: { input_tokens: 100, output_tokens: 14 } },
  ].map(event => JSON.stringify(event)).join("\n");
  function execute(binary, args) {
    if (args.includes("--help")) {
      return binary === "codex" ? { status: 0, stdout: "--json" } : help;
    }
    assert.notEqual(binary, "codex");
    assert.equal(args[args.indexOf("--sandbox") + 1], "read-only");
    assert.ok(args.includes("--ephemeral") && args.includes("--no-subagents"));
    assert.match(args.at(-1), /git diff .*--cached --/);
    return { status: 0, stdout: output };
  }
  const review = runReview(["--run", "--staged"], execute, gitFixture);
  assert.match(review.message, /114토큰\n검토 완료/);
  assert.doesNotMatch(review.message, /내부 명령 출력/);
  assert.equal(review.task, "리뷰/스테이징");
});

test("호환 CLI가 없거나 중간에 실패하면 성공 기록을 만들지 않는다", () => {
  const missing = () => ({ status: null });
  assert.throws(() => runReview(["--run"], missing, gitFixture), /호환되는 Codex CLI/);
  const failed = (binary, args) => args.includes("--help") ? help : { status: 1 };
  assert.throws(() => runReview(["--run"], failed, gitFixture), /실행 실패/);
  assert.throws(() => parseReview('{"type":"turn.failed"}'), /완료하지 못했/);
  assert.throws(() => parseReview('{"type":"turn.completed"}'), /리뷰 본문/);
  assert.throws(() => parseReview("민감한 원문"), error => {
    assert.match(error.message, /JSONL/);
    assert.doesNotMatch(error.message, /민감한 원문/);
    return true;
  });
});
