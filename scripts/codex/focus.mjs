import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { recordRun } from "./usage.mjs";

const scenarios = {
  group: {
    label: "친구·그룹 주소 복원",
    web: "group-navigation",
  },
  account: {
    label: "웹·앱 회원 탈퇴 응답 구분",
    web: "account-deletion-client",
    mobile: "membership",
  },
  backup: {
    label: "앱 기기 기록 백업과 응답 유실",
    mobile: "device-backup",
  },
  lists: {
    label: "영화 리스트 공개 범위 (메모리 PGlite)",
    web: "film-lists",
  },
};

const usage = [
  "npm run test:focus -- <검사 이름>",
  ...Object.entries(scenarios).map(([name, scenario]) => `  ${name}  ${scenario.label}`),
].join("\n");

function describeFailure(result) {
  if (result.error) {
    return result.error.message;
  }
  const output = result.stdout ?? "";
  const firstFailure = output.search(/^not ok /m);
  const diagnostic = firstFailure >= 0 ? output.slice(firstFailure) : result.stderr || output;
  return diagnostic.trim().slice(0, 900) || "테스트 결과를 확인할 수 없습니다.";
}

export function runFocus(args, execute = spawnSync) {
  const [name] = args;
  if (!args.length || (args.length === 1 && name === "--list")) {
    return { exitCode: 0, message: usage };
  }
  if (args.length !== 1 || !Object.hasOwn(scenarios, name)) {
    return { exitCode: 2, message: "검사 이름을 하나만 선택하세요.\n" + usage };
  }

  const scenario = scenarios[name];
  const startedAt = performance.now();
  let passed = 0;
  let total = 0;
  for (const workspace of ["web", "mobile"]) {
    const suite = scenario[workspace];
    if (!suite) {
      continue;
    }
    const cwd = "apps/" + workspace;
    const flags = ["--import", "tsx", "--test", "--test-reporter=tap"];
    if (workspace === "web") {
      flags.push("--conditions=react-server", "--test-concurrency=2");
    }
    flags.push(`tests/${suite}.test.ts`);
    const result = execute(process.execPath, flags, { cwd, encoding: "utf8" });
    const passCount = Number(result.stdout?.match(/^# pass (\d+)$/m)?.[1]);
    const testCount = Number(result.stdout?.match(/^# tests (\d+)$/m)?.[1]);
    if (result.status !== 0 || !passCount || !testCount) {
      const reproduce = `cd ${cwd} && node ${flags.join(" ")}`;
      return {
        exitCode: 1,
        message: [scenario.label + " 검사 실패", describeFailure(result), reproduce].join("\n"),
      };
    }
    passed += passCount;
    total += testCount;
  }

  const elapsedMs = Math.round(performance.now() - startedAt);
  return {
    exitCode: 0,
    message: `${scenario.label} · ${passed}/${total} 통과 · ${elapsedMs}ms`,
    elapsedMs,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { exitCode, message, elapsedMs } = runFocus(process.argv.slice(2));
  if (exitCode) {
    console.error(message);
  } else {
    console.log(message);
    if (elapsedMs !== undefined) {
      recordRun("검사/" + process.argv[2], elapsedMs);
    }
  }
  process.exitCode = exitCode;
}
