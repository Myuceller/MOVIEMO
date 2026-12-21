import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { repositoryRoot } from "../scripts/workspace-paths";

// Execute the configured shell command with stand-ins for the DB check and Next.js build.
async function prepareBuild(t: TestContext) {
  const config = await readFile(join(repositoryRoot, "vercel.json"), "utf8");
  const { buildCommand } = JSON.parse(config) as { buildCommand: string };
  const bin = await mkdtemp(join(tmpdir(), "vercel-build-"));
  t.after(() => rm(bin, { recursive: true, force: true }));
  await writeFile(join(bin, "node"), `#!/bin/sh
echo "node $*"
case "$*" in
  *check-deployment-env.mjs) exit "$ENV_STATUS" ;;
  *"db.ts check-deployment")
    [ "$TSX_TSCONFIG_PATH" = apps/web/tsconfig.json ] || exit 2
    exit "$DB_STATUS" ;;
  *) exit 3 ;;
esac
`, { mode: 0o755 });
  await writeFile(join(bin, "npm"), '#!/bin/sh\necho "npm $*"\n', { mode: 0o755 });

  return function runBuild(environment: string, envStatus = 0, dbStatus = 0) {
    return spawnSync("sh", ["-c", buildCommand], {
      cwd: repositoryRoot,
      encoding: "utf8",
      env: {
        NODE_ENV: "production",
        PATH: bin + ":/usr/bin:/bin",
        VERCEL_ENV: environment,
        ENV_STATUS: String(envStatus),
        DB_STATUS: String(dbStatus),
      },
    });
  };
}

test("production builds only after both read-only checks succeed", async t => {
  const runBuild = await prepareBuild(t);
  const build = runBuild("production");
  assert.equal(build.status, 0, build.stderr);
  assert.deepEqual(build.stdout.trim().split("\n"), [
    "node apps/web/scripts/check-deployment-env.mjs",
    "node --conditions=react-server --import tsx apps/web/scripts/db.ts check-deployment",
    "npm run build",
  ]);

  const invalidEnv = runBuild("production", 1);
  assert.equal(invalidEnv.status, 1);
  assert.doesNotMatch(invalidEnv.stdout, /db\.ts|npm run build/);

  const invalidDb = runBuild("production", 0, 1);
  assert.equal(invalidDb.status, 1);
  assert.match(invalidDb.stdout, /db\.ts check-deployment/);
  assert.doesNotMatch(invalidDb.stdout, /npm run build/);
});

test("previews skip the production database and a missing environment stops the build", async t => {
  const runBuild = await prepareBuild(t);
  for (const environment of ["preview", "development"]) {
    const result = runBuild(environment);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "npm run build");
  }

  const missing = runBuild("");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /VERCEL_ENV/);
  assert.equal(missing.stdout, "");
});
