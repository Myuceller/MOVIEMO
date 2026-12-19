import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { formatDatabaseFailure } from "../scripts/db-diagnostics";

test("database errors report the failed stage and SQLSTATE without credentials or SQL", () => {
  const error = Object.assign(new Error("never-print-this-password"), {
    code: "42P01",
    detail: "never-print-this-detail",
    query: "SELECT 'never-print-this-sql'",
  });
  const log = formatDatabaseFailure("check-schema", error).join("\n");

  assert.match(log, /stage=check-schema/);
  assert.match(log, /code=42P01/);
  assert.match(log, /마이그레이션 이력/);
  assert.doesNotMatch(log, /never-print-this|SELECT/);
});

test("nested and aggregate errors retain safe codes and hints once, even with a cycle", () => {
  const connectionRefused = Object.assign(new Error("never-print-this-host"), {
    code: "ECONNREFUSED",
  });
  const networkError = Object.assign(new Error("never-print-this-url"), { code: "EPIPE" });
  const tlsError = Object.assign(new Error("never-print-this-key"), {
    code: "ERR_OSSL_PEM_NO_START_LINE",
  });
  const aggregate = new AggregateError(
    [connectionRefused, networkError, connectionRefused, new Error("outer", { cause: tlsError })],
    "never-print-this-aggregate",
  );
  Object.assign(connectionRefused, { cause: aggregate });
  const log = formatDatabaseFailure("connect", aggregate).join("\n");

  assert.match(log, /stage=connect/);
  assert.match(log, /type=AggregateError/);
  assert.match(log, /code=ECONNREFUSED, EPIPE, ERR_OSSL_PEM_NO_START_LINE/);
  assert.match(log, /DB 연결이 거절되었습니다/);
  assert.equal(log.match(/ECONNREFUSED/g)?.length, 1);
  assert.doesNotMatch(log, /never-print-this/);
});

test("unsafe arbitrary codes and non-Error values are replaced with fixed diagnostic fields", () => {
  for (const code of ["never-print-this-password", "42P01\n", "ERR_TEST\n::error::secret"]) {
    const log = formatDatabaseFailure(
      "connection-config", Object.assign(new Error("never-print-this-message"), { code }),
    ).join("\n");
    assert.match(log, /code=UNKNOWN/);
    assert.match(log, /DATABASE_URL/);
    assert.doesNotMatch(log, /never-print-this|::error::|42P01/);
  }
  assert.match(formatDatabaseFailure("close-pool", "never-print-this-value")[0], /type=UnknownError/);
});

test("authentication and timeout errors without codes use existing safe hints", () => {
  const authentication = formatDatabaseFailure(
    "connect", new Error("SASL: password authentication failed for never-print-this-user"),
  ).join("\n");
  assert.match(authentication, /DB 비밀번호 인증 실패/);
  assert.doesNotMatch(authentication, /never-print-this/);

  const timeout = formatDatabaseFailure(
    "connect", new Error("Connection terminated due to connection timeout: never-print-this-host"),
  ).join("\n");
  assert.match(timeout, /DB 연결 시간이 초과되었습니다/);
  assert.doesNotMatch(timeout, /never-print-this/);
});

test("deployment CLI reports malformed DB configuration without exposing the URL", () => {
  const result = spawnSync(
    process.execPath,
    ["--conditions=react-server", "--import", "tsx", "scripts/db.ts", "check-deployment"],
    {
      env: {
        PATH: process.env.PATH,
        NODE_ENV: "production",
        DATABASE_URL: "never-print-this-invalid-database-url",
      },
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /stage=connection-config/);
  assert.match(result.stderr, /code=ERR_INVALID_URL/);
  assert.doesNotMatch(result.stdout + result.stderr, /never-print-this/);
});
