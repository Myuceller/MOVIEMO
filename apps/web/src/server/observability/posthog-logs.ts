import { ROOT_CONTEXT } from "@opentelemetry/api";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { SeverityNumber } from "@opentelemetry/api-logs";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { readPostHogConfig } from "@/lib/analytics/policy";

function createProvider(): LoggerProvider | null {
  if (process.env.NODE_ENV !== "production") return null;

  const config = readPostHogConfig(
    process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim(),
    process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim(),
  );
  if (!config) return null;

  try {
    return new LoggerProvider({
      resource: resourceFromAttributes({ "service.name": "scenelog" }),
      processors: [new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: `${config.host}/i/v1/logs`,
          headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
        }),
      })],
    });
  } catch {
    // 운영 로그 초기화 오류가 서비스 요청을 막아서는 안 됩니다.
    return null;
  }
}

const loggerProvider = createProvider();
const operationalEvents = {
  server_started: { body: "scenelog server started", severityNumber: SeverityNumber.INFO, severityText: "INFO" },
  unexpected_api_error: { body: "unhandled api error", severityNumber: SeverityNumber.ERROR, severityText: "ERROR" },
} as const;

type OperationalEvent = keyof typeof operationalEvents;

/** 고정된 운영 이벤트만 전송하며 요청별 추적 ID는 연결하지 않습니다. */
export function emitPostHogLog(event: OperationalEvent): void {
  if (!Object.hasOwn(operationalEvents, event)) return;

  try {
    loggerProvider?.getLogger("scenelog-server").emit({
      ...operationalEvents[event],
      attributes: { category: event },
      context: ROOT_CONTEXT,
    });
  } catch {
    // 로그 전송 실패가 요청 처리를 막아서는 안 됩니다.
  }
}

export function registerPostHogLogs() {
  if (!loggerProvider) return;
  emitPostHogLog("server_started");
  process.once("beforeExit", () => { void shutdownPostHogLogs(); });
}

export async function shutdownPostHogLogs(): Promise<void> {
  try {
    await loggerProvider?.shutdown();
  } catch {
    // 종료 중 오류는 무시합니다.
  }
}
