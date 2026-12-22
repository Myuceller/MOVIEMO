import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const required = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  POLICY_OPERATOR_NAME: "테스트 운영자",
  POLICY_CONTACT_EMAIL: "contact@example.invalid",
  DATABASE_URL: "postgresql://example:never-print-this-password@db.example.com/app",
  TMDB_READ_ACCESS_TOKEN: "never-print-this-token",
};

function check(env: Record<string, string>) {
  return spawnSync(process.execPath, ["scripts/check-deployment-env.mjs"], { env: { ...env, NODE_ENV: "production" }, encoding: "utf8" });
}

test("운영 문의처는 이름과 이메일만 있으면 되고 둘 중 하나가 비면 배포를 중단한다", () => {
  assert.equal(check(required).status, 0);
  for (const key of ["POLICY_OPERATOR_NAME", "POLICY_CONTACT_EMAIL"]) {
    const result = check({ ...required, [key]: "  " });
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(key));
    assert.doesNotMatch(result.stdout + result.stderr, /테스트 운영자|contact@example\.invalid/);
  }
});

test("deployment stops when DB configuration is missing or blank, without printing credentials", () => {
  for (const value of [undefined, "   "]) {
    const env: Record<string, string> = { ...required };
    if (value === undefined) delete env.DATABASE_URL;
    else env.DATABASE_URL = value;
    const result = check(env);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /DATABASE_URL/);
    assert.doesNotMatch(result.stdout + result.stderr, /never-print-this/);
  }
});

test("deployment rejects masked or invalid DB URLs before connecting without logging the input", () => {
  const invalidUrls = [
    "********",
    "[REDACTED]",
    "postgres:masked",
    "postgresql:///db",
    "https://never-print-this.example.com",
  ];
  for (const databaseUrl of invalidUrls) {
    const result = check({ ...required, DATABASE_URL: databaseUrl });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid DATABASE_URL/);
    assert.ok(!(result.stdout + result.stderr).includes(databaseUrl));
    assert.doesNotMatch(result.stdout + result.stderr, /never-print-this|sb_publishable_test/);
  }
});

test("deployment accepts both PostgreSQL URL schemes without printing credentials", () => {
  for (const protocol of ["postgres", "postgresql"]) {
    const databaseUrl = required.DATABASE_URL.replace("postgresql:", protocol + ":");
    const result = check({ ...required, DATABASE_URL: databaseUrl });
    assert.equal(result.status, 0);
    assert.doesNotMatch(result.stdout + result.stderr, /never-print-this|sb_publishable_test/);
  }
});
