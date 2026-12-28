import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { devCommand, preparePorts, readPorts } from "./worktree.mjs";

function temporaryProject(context) {
  const root = mkdtempSync(join(tmpdir(), "moviemo-worktree-"));
  context.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("초기화하지 않은 기존 폴더는 기존 서버 설정을 그대로 사용한다", context => {
  const root = temporaryProject(context);
  const env = { PORT: "3456", RCT_METRO_PORT: "8090" };
  assert.deepEqual(devCommand(root, "web", env), { args: ["run", "dev:web"], env });
  assert.deepEqual(devCommand(root, "mobile", env), { args: ["run", "dev:mobile"], env });
  assert.deepEqual(readdirSync(root), []);
});

test("새 Worktree의 Expo는 같은 폴더의 웹 포트를 사용하고 재시작해도 주소가 유지된다", async context => {
  const root = temporaryProject(context);
  const ports = await preparePorts(root);
  assert.notEqual(ports.web, ports.metro);
  assert.deepEqual(await preparePorts(root), ports);
  const web = devCommand(root, "web", {});
  const mobile = devCommand(root, "mobile", {});
  assert.equal(web.args[web.args.indexOf("--port") + 1], String(ports.web));
  assert.equal(mobile.args[mobile.args.indexOf("--port") + 1], String(ports.metro));
  assert.equal(mobile.env.EXPO_PUBLIC_API_URL, "http://127.0.0.1:" + ports.web);
  assert.deepEqual(readdirSync(root), [".local"]);
});

test("직접 설정한 앱 서버 주소와 환경 파일을 덮어쓰지 않는다", async context => {
  const root = temporaryProject(context);
  await preparePorts(root);
  const env = { EXPO_PUBLIC_API_URL: "https://test.example.org" };
  assert.deepEqual(devCommand(root, "mobile", env).env, env);

  const mobile = join(root, "apps/mobile");
  mkdirSync(mobile, { recursive: true });
  const path = join(mobile, ".env.local");
  const content = "EXPO_PUBLIC_API_URL=https://staging.example.org\n";
  writeFileSync(path, content);
  assert.deepEqual(devCommand(root, "mobile", {}).env, {});
  assert.equal(readFileSync(path, "utf8"), content);
});

test("잘못된 포트를 임의로 바꾸거나 다른 서버에 연결하지 않는다", context => {
  const root = temporaryProject(context);
  mkdirSync(join(root, ".local"));
  for (const ports of [{ web: 3000, metro: 3000 }, { web: 0, metro: 8081 }, { web: 3000, metro: 65536 }]) {
    writeFileSync(join(root, ".local/codex-ports.json"), JSON.stringify(ports));
    assert.throws(() => readPorts(root), /포트/);
  }
});
