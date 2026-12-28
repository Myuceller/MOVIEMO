import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readTokenCounts, recordRun } from "./usage.mjs";

const cliCandidates = [
  "codex",
  "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
  "/Applications/Codex.app/Contents/Resources/codex",
];

const reviewFlags = [
  "exec", "--sandbox", "read-only", "--ephemeral", "--json", "--ignore-user-config",
  "--no-read-memories", "--no-subagents", "--web-search", "disabled",
];

// PATH 앞쪽에 구버전이 남아 있을 수 있다. 전역 설치나 설정을 바꾸지 않는다.
function findCli(execute) {
  for (const binary of cliCandidates) {
    const help = execute(binary, ["exec", "--help"], { encoding: "utf8" });
    const requiredFlags = reviewFlags.filter(flag => flag.startsWith("--"));
    if (help.status === 0 && requiredFlags.every(flag => help.stdout.includes(flag))) {
      return binary;
    }
  }
  return null;
}

function git(args) {
  return execFileSync("git", ["-c", "core.quotePath=false", ...args], { encoding: "utf8" }).trim();
}

function reviewScope(staged, runGit) {
  if (staged) return "--cached";
  try {
    return runGit(["merge-base", "origin/dev", "HEAD"]);
  } catch {
    throw new Error("origin/dev 기준을 찾지 못했습니다. git fetch origin dev 후 다시 실행하세요.");
  }
}

export function parseReview(output) {
  let message;
  let completed;
  for (const line of output.split("\n")) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      throw new Error("CLI에서 받은 JSONL을 읽지 못했습니다. 버전을 확인하세요.");
    }
    if (event.type === "turn.failed" || event.type === "error") {
      throw new Error("Codex가 리뷰를 완료하지 못했습니다.");
    }
    if (event.type === "item.completed" && event.item?.type === "agent_message") {
      message = event.item.text;
    }
    if (event.type === "turn.completed") {
      completed = event;
    }
  }
  if (!completed || !message?.trim()) {
    throw new Error("완료 이벤트 또는 리뷰 본문이 없습니다. CLI 버전을 확인하세요.");
  }
  return { message, usage: completed.usage };
}

export function runReview(args, execute = spawnSync, runGit = git) {
  if (args.some(arg => !["--staged", "--run"].includes(arg))) {
    throw new Error("사용법  npm run codex:review -- [--staged] [--run]");
  }
  const staged = args.includes("--staged");
  const scope = staged ? "스테이징" : "origin/dev";
  const ref = reviewScope(staged, runGit);
  const diffArgs = ["diff", "--no-ext-diff", "--no-textconv", ref];
  const stats = runGit([...diffArgs, "--stat=90,60,20", "--"]);
  const untracked = runGit(["ls-files", "--others", "--exclude-standard", "-z"]);
  const untrackedCount = untracked.split("\0").filter(Boolean).length;
  const binary = findCli(execute);
  const preview = [
    scope + " 기준 · 미추적 파일 " + untrackedCount + "개 제외",
    stats || "검토할 변경이 없습니다.",
    binary ? "CLI  " + binary : "호환되는 Codex CLI를 찾지 못했습니다.",
  ].join("\n");

  if (!stats || !args.includes("--run")) {
    const command = staged ? "--staged --run" : "--run";
    const hint = stats && binary ? "\n모델 사용량이 발생하는 리뷰  npm run codex:review -- " + command : "";
    return { message: preview + "\n모델 호출 없음" + hint };
  }
  if (!binary) {
    throw new Error(preview);
  }

  const prompt = [
    "무비모 AGENTS.md의 Code Review Rules를 적용해 읽기 전용으로 검토해.",
    "아래 Git 명령을 실행하고 출력에 나타나는 변경만 검토해.",
    "git " + diffArgs.join(" ") + " --",
    "미추적 파일과 비밀 설정은 열지 말고 외부 서비스 호출, 수정, 댓글, 테스트 실행을 생략해.",
    "새로 생긴 결함만 파일·줄, 재현 조건, 사용자 영향 순으로 최대 3건까지 한국어로 써 줘.",
    "문제가 없으면 그렇게 적고 확인하지 못한 범위도 알려 줘.",
  ].join("\n");
  const startedAt = performance.now();
  const result = execute(binary, [...reviewFlags, prompt], {
    encoding: "utf8",
    timeout: 300_000,
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const elapsedMs = Math.round(performance.now() - startedAt);
  if (result.error || result.status !== 0) {
    const reason = result.error?.code ?? result.signal ?? result.status;
    throw new Error(`리뷰 실행 실패 (${reason}). ${binary} login status 와 연결 상태를 확인하세요.`);
  }
  const { message, usage } = parseReview(result.stdout);
  const tokens = readTokenCounts(usage);
  const total = tokens ? tokens.input + tokens.output + "토큰" : "토큰 미확인";
  return {
    message: `${scope} 검토 · 미추적 파일 ${untrackedCount}개 제외 · ${elapsedMs}ms · ${total}\n${message}`,
    task: "리뷰/" + scope,
    elapsedMs,
    usage,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const review = runReview(process.argv.slice(2));
    console.log(review.message);
    if (review.task) {
      recordRun(review.task, review.elapsedMs, review.usage);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
