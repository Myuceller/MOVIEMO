import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { runFocus } from "./focus.mjs";

test("목록과 잘못된 선택은 테스트 프로세스를 시작하지 않는다", () => {
  const neverRun = () => assert.fail("실행할 검사가 없습니다.");
  const help = runFocus([], neverRun);
  assert.equal(help.exitCode, 0);
  assert.equal(help.elapsedMs, undefined);
  assert.deepEqual(runFocus(["--list"], neverRun), help);
  for (const args of [["unknown"], ["constructor"], ["account", "--watch"]]) {
    assert.equal(runFocus(args, neverRun).exitCode, 2);
  }
});

test("선택한 파일만 기존 웹·앱의 Node 실행 옵션으로 검사한다", () => {
  const expectedFiles = {
    group: ["apps/web/tests/group-navigation.test.ts"],
    account: [
      "apps/web/tests/account-deletion-client.test.ts",
      "apps/mobile/tests/membership.test.ts",
    ],
    backup: ["apps/mobile/tests/device-backup.test.ts"],
    lists: ["apps/web/tests/film-lists.test.ts"],
  };
  for (const [name, files] of Object.entries(expectedFiles)) {
    const selectedFiles = [];
    const result = runFocus([name], (node, args, { cwd }) => {
      assert.equal(node, process.execPath);
      assert.deepEqual(args.slice(0, 4), ["--import", "tsx", "--test", "--test-reporter=tap"]);
      const webOptions = ["--conditions=react-server", "--test-concurrency=2"];
      assert.deepEqual(args.slice(4, -1), cwd === "apps/web" ? webOptions : []);
      const path = cwd + "/" + args.at(-1);
      assert.ok(existsSync(path), path);
      selectedFiles.push(path);
      return { status: 0, stdout: "# tests 1\n# pass 1\n" };
    });
    assert.equal(result.exitCode, 0);
    assert.ok(Number.isInteger(result.elapsedMs) && result.elapsedMs >= 0);
    assert.deepEqual(selectedFiles, files);
    assert.ok(result.message.includes(`${files.length}/${files.length} 통과`));
  }
});

test("웹이 성공해도 앱이 실패하면 첫 오류와 재현 명령을 짧게 남긴다", () => {
  const result = runFocus(["account"], (node, args, { cwd }) => {
    if (cwd === "apps/web") {
      return { status: 0, stdout: "# tests 5\n# pass 5\n" };
    }
    return { status: 1, stdout: "ok 1\nnot ok 2 - 탈퇴 지연\n" + "x".repeat(2000) };
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.elapsedMs, undefined);
  assert.match(result.message, /not ok 2 - 탈퇴 지연/);
  assert.match(result.message, /cd apps\/mobile && node .*tests\/membership\.test\.ts/);
  assert.ok(result.message.length < 1100);
});

test("테스트 프로세스 시작 실패 또는 빈 보고서는 통과로 간주하지 않는다", () => {
  const failed = runFocus(["group"], () => ({ error: new Error("실행 불가"), status: null }));
  assert.equal(failed.exitCode, 1);
  assert.match(failed.message, /실행 불가/);
  assert.equal(runFocus(["group"], () => ({ status: 0, stdout: "" })).exitCode, 1);
});
