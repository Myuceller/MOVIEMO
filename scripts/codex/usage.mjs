import {
  appendFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const historyFile = "codex-usage.jsonl";
const timerFile = "codex-timer.json";

function isCount(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

// CLI의 입력 토큰에 캐시가, 출력 토큰에 추론이 이미 포함된다.
export function readTokenCounts(usage) {
  const input = usage?.input_tokens;
  const output = usage?.output_tokens;
  const cached = usage?.cached_input_tokens;
  if (!isCount(input) || !isCount(output)) {
    return null;
  }
  return { input, output, cached: isCount(cached) && cached <= input ? cached : null };
}

function saveRun(task, elapsedMs, usage, directory) {
  const run = { task, elapsedMs, tokens: readTokenCounts(usage), at: new Date().toISOString() };
  mkdirSync(directory, { recursive: true });
  appendFileSync(join(directory, historyFile), JSON.stringify(run) + "\n", { mode: 0o600 });
}

export function recordRun(task, elapsedMs, usage = null, directory = ".local") {
  // 검사나 모델 요청은 이미 완료됐다. 통계 기록 실패로 재실행을 유도하지 않는다.
  try {
    saveRun(task, elapsedMs, usage, directory);
  } catch {
    console.warn("작업은 완료됐지만 측정값을 저장하지 못했습니다. .local 쓰기 권한을 확인하세요.");
  }
}

function readTimer(path) {
  try {
    const state = JSON.parse(readFileSync(path, "utf8"));
    if (/^수동\/[가-힣A-Za-z0-9_-]{1,24}$/.test(state?.task) && isCount(state.startedAt)) {
      return state;
    }
  } catch {
    // 손상된 파일 내용은 터미널에 노출하지 않는다.
  }
  throw new Error("측정 시작 기록을 읽을 수 없습니다. .local/codex-timer.json을 확인하세요.");
}

function parseRun(line) {
  try {
    const run = JSON.parse(line);
    if (!/^(검사|수동|리뷰)\/[가-힣A-Za-z0-9_/-]{1,24}$/.test(run?.task) || !isCount(run.elapsedMs)) {
      return null;
    }
    if (run.tokens !== null && (!isCount(run.tokens?.input) || !isCount(run.tokens?.output))) {
      return null;
    }
    return run;
  } catch {
    return null;
  }
}

function describeRun(run) {
  const time = (run.elapsedMs / 1000).toFixed(2) + "초";
  if (run.task.startsWith("검사/")) {
    return time + " · 모델 호출 없음";
  }
  if (!run.tokens) {
    return time + " · 토큰 미확인";
  }
  const { input, output, cached } = run.tokens;
  const cacheInfo = isCount(cached) ? ` 중 캐시 ${cached}` : "";
  return `${time} · ${input + output}토큰 (입력 ${input}${cacheInfo}, 출력 ${output})`;
}

function report(directory) {
  const path = join(directory, historyFile);
  const recent = new Map();
  let skipped = 0;
  if (existsSync(path)) {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line) continue;
      const run = parseRun(line);
      if (!run) {
        skipped++;
        continue;
      }
      const previous = recent.get(run.task)?.at(-1);
      recent.set(run.task, [previous, run].filter(Boolean));
    }
  }
  const lines = ["작업별 직전 → 최근 실행 (이 폴더 기준)"];
  if (skipped) {
    lines.push(`손상된 측정 기록 ${skipped}건을 건너뛰었습니다.`);
  }
  for (const [task, runs] of recent) {
    lines.push(task + "  " + runs.map(describeRun).join(" → "));
  }
  if (!recent.size) {
    lines.push("아직 기록이 없습니다. npm run test:focus -- group 으로 시작하세요.");
  }
  const timer = join(directory, timerFile);
  if (existsSync(timer)) {
    lines.push("측정 중 · " + readTimer(timer).task);
  }
  return lines.join("\n");
}

export function usageCommand(args, directory = ".local") {
  const [command, label] = args;
  const timer = join(directory, timerFile);
  if (args.length === 0) {
    return report(directory);
  }
  if (command === "start" && args.length === 2 && /^[가-힣A-Za-z0-9_-]{1,24}$/.test(label)) {
    if (existsSync(timer)) {
      throw new Error("진행 중인 측정이 있습니다. npm run codex:usage -- stop 으로 끝내세요.");
    }
    mkdirSync(directory, { recursive: true });
    const task = "수동/" + label;
    const state = { task, startedAt: Date.now() };
    writeFileSync(timer, JSON.stringify(state), { flag: "wx", mode: 0o600 });
    return task + " 측정 시작 · 종료하려면 npm run codex:usage -- stop";
  }
  if (command === "stop" && args.length === 1) {
    if (!existsSync(timer)) {
      throw new Error("이 폴더에서 시작한 측정이 없습니다.");
    }
    const { task, startedAt } = readTimer(timer);
    const elapsedMs = Date.now() - startedAt;
    if (!isCount(elapsedMs)) {
      throw new Error("시작 시각을 확인하세요.");
    }
    saveRun(task, elapsedMs, null, directory);
    unlinkSync(timer);
    return report(directory);
  }
  throw new Error("사용법  npm run codex:usage [-- start 작업명 | -- stop]");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    console.log(usageCommand(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
