import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { SeverityNumber, type AnyValueMap } from "@opentelemetry/api-logs";
import { resourceFromAttributes } from "@opentelemetry/resources";

// PostHog 로그 전용 로거입니다. 이 모듈이 직접 내보내는 로그만 PostHog로 전송되며,
// 기존 console 출력이나 다른 로거는 건드리지 않습니다.
const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

function createProvider(): LoggerProvider | null {
  if (!token || !host) {
    if (process.env.NODE_ENV !== "production") {
      const missing = !token ? "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN" : "NEXT_PUBLIC_POSTHOG_HOST";
      console.warn(`${missing} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missing} is configured`);
    }
    return null;
  }
  return new LoggerProvider({
    resource: resourceFromAttributes({ "service.name": "scenelog" }),
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: `${host.replace(/\/+$/, "")}/i/v1/logs`,
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        }),
      }),
    ],
  });
}

// 로거는 전역 logs API가 아니라 직접 만든 LoggerProvider에서 가져옵니다.
const loggerProvider = createProvider();
const logger = loggerProvider?.getLogger("scenelog-server") ?? null;

type Level = "info" | "warn" | "error";
const severity: Record<Level, SeverityNumber> = {
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

/** 로그를 큐에 넣고 바로 반환합니다. 전송을 기다리지 않으며 실패해도 앱 동작에 영향이 없습니다. */
export function emitPostHogLog(level: Level, body: string, attributes: AnyValueMap = {}): void {
  try {
    logger?.emit({ body, severityNumber: severity[level], severityText: level.toUpperCase(), attributes });
  } catch {
    // 로그 전송 실패가 요청 처리를 막아서는 안 됩니다.
  }
}

/** 서버 종료 시에만 호출합니다. */
export async function shutdownPostHogLogs(): Promise<void> {
  try {
    await loggerProvider?.shutdown();
  } catch {
    // 종료 중 오류는 무시합니다.
  }
}
