import "server-only";
import type { ApiErrorResponse } from "@/types/api";
import { emitPostHogLog } from "@/server/observability/posthog-logs";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** 외부 응답 본문, 토큰, 스택 등 내부 정보는 클라이언트에 전달하지 않습니다. */
export function errorResponse(error: unknown): Response {
  const safeError = error instanceof ApiError
    ? error
    : new ApiError(500, "INTERNAL_ERROR", "요청을 처리하지 못했습니다.");

  // 예기치 못한 오류만 기록합니다. 메시지, 스택, 사용자 정보는 포함하지 않습니다.
  if (!(error instanceof ApiError)) {
    emitPostHogLog("error", "unhandled api error", { code: safeError.code, error_name: error instanceof Error ? error.name : typeof error });
  }

  return Response.json(
    { error: { code: safeError.code, message: safeError.message } } satisfies ApiErrorResponse,
    { status: safeError.status, headers: { "Cache-Control": "no-store" } },
  );
}
