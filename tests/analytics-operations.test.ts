import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test, { type TestContext } from "node:test";
import type { LogRecord } from "@opentelemetry/api";

// Reload the server logger for each scenario because its provider is initialized at module load.
const loadModule = createRequire(import.meta.url);
const loggerPath = loadModule.resolve("../src/server/observability/posthog-logs.ts");
const errorsPath = loadModule.resolve("../src/server/http/errors.ts");
const { ROOT_CONTEXT, trace } = loadModule("@opentelemetry/api") as typeof import("@opentelemetry/api");
const { LoggerProvider } = loadModule("@opentelemetry/sdk-logs") as typeof import("@opentelemetry/sdk-logs");
const { OTLPLogExporter } = loadModule("@opentelemetry/exporter-logs-otlp-http") as typeof import("@opentelemetry/exporter-logs-otlp-http");

const validEnvironment = {
  NODE_ENV: "production",
  NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "phc_fake",
  NEXT_PUBLIC_POSTHOG_HOST: "https://us.i.posthog.com",
};

type OperationalEnvironment = typeof validEnvironment;

async function inspectOperationalRecords(
  context: TestContext,
  environment: OperationalEnvironment,
) {
  const originalEnvironment = Object.keys(environment).map(key => [key, process.env[key]] as const);
  const originalCache = [loggerPath, errorsPath].map(path => [path, loadModule.cache[path]] as const);
  const records: LogRecord[] = [];
  const exportMock = context.mock.method(OTLPLogExporter.prototype, "export", () => {
    assert.fail("The operational privacy test must not make exporter requests");
  });
  context.mock.method(LoggerProvider.prototype, "getLogger", () => ({
    emit(record: LogRecord) { records.push(record); },
    enabled: () => true,
  }));

  let shutdown: (() => Promise<void>) | undefined;
  try {
    Object.assign(process.env, environment);
    for (const [path] of originalCache) delete loadModule.cache[path];

    const { emitPostHogLog, shutdownPostHogLogs } = loadModule(loggerPath) as typeof import("../src/server/observability/posthog-logs");
    shutdown = shutdownPostHogLogs;
    const { ApiError, errorResponse } = loadModule(errorsPath) as typeof import("../src/server/http/errors");

    emitPostHogLog("server_started");
    const privateError = Object.assign(new Error("private-message someone@example.org"), {
      name: "private-name",
      stack: "private-stack",
      userId: "private-user-id",
    });
    const unexpected = errorResponse(privateError);
    assert.equal(unexpected.status, 500);
    assert.deepEqual(await unexpected.json(), {
      error: { code: "INTERNAL_ERROR", message: "요청을 처리하지 못했습니다." },
    });
    const expected = errorResponse(new ApiError(401, "AUTH_REQUIRED", "로그인 필요"));
    assert.equal(expected.status, 401);
    assert.deepEqual(await expected.json(), { error: { code: "AUTH_REQUIRED", message: "로그인 필요" } });

    // JavaScript callers must also be restricted to the fixed operational categories.
    emitPostHogLog("someone@example.org" as never);
    emitPostHogLog("toString" as never);
    return records;
  } finally {
    try {
      await shutdown?.();
      assert.equal(exportMock.mock.callCount(), 0);
    } finally {
      for (const [key, value] of originalEnvironment) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      for (const [path, cached] of originalCache) {
        if (cached) loadModule.cache[path] = cached;
        else delete loadModule.cache[path];
      }
      context.mock.restoreAll();
    }
  }
}

test("operational logs contain fixed service events and no request trace or private exception details", async context => {
  const records = await inspectOperationalRecords(context, validEnvironment);
  assert.equal(records.length, 2);
  assert.deepEqual(records.map(({ body, attributes, severityText }) => ({ body, attributes, severityText })), [
    { body: "scenelog server started", attributes: { category: "server_started" }, severityText: "INFO" },
    { body: "unhandled api error", attributes: { category: "unexpected_api_error" }, severityText: "ERROR" },
  ]);
  for (const record of records) {
    assert.equal(record.context, ROOT_CONTEXT);
    assert.equal(trace.getSpanContext(record.context), undefined);
  }
  assert.doesNotMatch(JSON.stringify(records), /private-|someone@example\.org|AUTH_REQUIRED/);
});

test("operational logs stay disabled in development and with invalid or missing configuration", async context => {
  const disabledEnvironments = [
    { ...validEnvironment, NODE_ENV: "development" },
    { ...validEnvironment, NEXT_PUBLIC_POSTHOG_HOST: "https://example.invalid" },
    { ...validEnvironment, NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "phx_invalid" },
    { ...validEnvironment, NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "" },
    { ...validEnvironment, NEXT_PUBLIC_POSTHOG_HOST: "" },
  ];
  for (const environment of disabledEnvironments) {
    assert.deepEqual(await inspectOperationalRecords(context, environment), []);
  }
});
