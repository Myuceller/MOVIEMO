import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { load as parseYaml } from "js-yaml";
import { parse as parseToml } from "smol-toml";

function read(path) {
  return readFileSync(path, "utf8");
}

function checkText(value, label) {
  assert.equal(typeof value, "string", label);
  assert.ok(value.trim(), label + " 값이 비어 있습니다.");
}

function checkLinks(path, markdown) {
  for (const [, target] of markdown.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    if (/^(?:[a-z]+:|#)/i.test(target)) continue;
    const file = target.split("#")[0];
    assert.ok(existsSync(resolve(dirname(path), file)), path + "에서 찾을 수 없는 링크 " + target);
  }
}

const instructions = read("AGENTS.md");

test("작업 지침이 가리키는 문서와 전문 에이전트가 존재한다", () => {
  checkLinks("AGENTS.md", instructions);
  assert.match(instructions, /^## Code Review Rules$/m);
  const names = new Set();
  for (const file of readdirSync(".codex/agents").filter(name => name.endsWith(".toml"))) {
    const agent = parseToml(read(".codex/agents/" + file));
    for (const key of ["name", "description", "developer_instructions"]) {
      checkText(agent[key], file + " " + key);
    }
    assert.ok(!names.has(agent.name), "중복된 역할 " + agent.name);
    names.add(agent.name);
  }
  const references = instructions.match(/\bmoviemo_\w+\b/g) ?? [];
  assert.ok(references.length > 0);
  for (const name of references) assert.ok(names.has(name), "역할 누락 " + name);
});

test("무비모 스킬의 이름과 호출 예시, 안내 문서가 일치한다", () => {
  const skills = new Set(readdirSync(".agents/skills").filter(name => name.startsWith("moviemo-")));
  assert.ok(skills.size > 0);
  for (const reference of (instructions + read("README.md")).matchAll(/\$(moviemo-[a-z0-9-]+)/g)) {
    assert.ok(skills.has(reference[1]), "스킬 누락 " + reference[1]);
  }
  for (const name of skills) {
    const directory = ".agents/skills/" + name;
    const path = directory + "/SKILL.md";
    const markdown = read(path);
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(markdown);
    assert.ok(frontmatter, path + "의 YAML 헤더가 없습니다.");
    const skill = parseYaml(frontmatter[1]);
    assert.equal(skill.name, name);
    checkText(skill.description, path + " description");
    checkText(markdown.slice(frontmatter[0].length), path);
    checkLinks(path, markdown);

    const ui = parseYaml(read(directory + "/agents/openai.yaml")).interface;
    for (const key of ["display_name", "short_description", "default_prompt"]) {
      checkText(ui[key], name + " " + key);
    }
    assert.ok(ui.default_prompt.split(/\s+/).includes("$" + name), "스킬 호출 예시 오류 " + name);
  }
});

test("작업 폴더 초기화와 실행 버튼의 명령·파일 경로를 실행 없이 검사한다", () => {
  const environment = parseToml(read(".codex/environments/environment.toml"));
  const { scripts } = JSON.parse(read("package.json"));
  assert.equal(environment.version, 1);
  assert.ok(environment.actions.length > 0);
  // 버튼이 npm을 거쳐 호출하는 명령도 실제 실행 전에 확인한다.
  const tools = ["codex:setup", "codex:review", "codex:usage", "test:focus"];
  for (const name of [...tools, "dev:web", "dev:mobile"]) {
    checkText(scripts[name], "npm 스크립트 누락 " + name);
    execFileSync("sh", ["-n", "-c", scripts[name]]);
  }
  for (const name of tools) {
    const script = /\bnode\s+(\S+\.mjs)\b/.exec(scripts[name])?.[1];
    assert.ok(script && existsSync(script), name + " 실행 파일 누락 " + script);
    execFileSync(process.execPath, ["--check", script]);
  }
  assert.equal(scripts["codex:review"], "node scripts/codex/review.mjs");

  const names = new Set();
  const commands = [environment.setup.script];
  for (const action of environment.actions) {
    checkText(action.name, "버튼 이름");
    assert.ok(!names.has(action.name), "중복된 버튼 " + action.name);
    names.add(action.name);
    assert.doesNotMatch(action.command, /codex:review\b.*--run\b/, "버튼은 리뷰 범위만 확인합니다.");
    commands.push(action.command);
  }
  execFileSync("sh", ["-n", ".codex/with-node.sh"]);
  for (const command of commands) {
    checkText(command, "실행 명령");
    execFileSync("sh", ["-n", "-c", command]);
    for (const [, name] of command.matchAll(/\bnpm (?:run )?([\w:-]+)/g)) {
      assert.ok(Object.hasOwn(scripts, name), "npm 스크립트 누락 " + name);
    }
    for (const file of command.split(/\s+/).filter(word => word.includes("/"))) {
      assert.ok(existsSync(file), "명령에서 참조한 파일 누락 " + file);
    }
  }
});
