import { getTranslator } from "@moviemo/i18n";
import { getClientLocale } from "@moviemo/i18n/store";
import type { ApiErrorResponse } from "@moviemo/types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  creationKey?: string;
  guestDeletion?: boolean;
  expectedJsonStatus?: number;
}

export async function requestJson<T>(
  origin: string,
  path: string,
  token?: string,
  options: RequestOptions = {},
): Promise<T> {
  const locale = getClientLocale();
  const t = getTranslator(locale);
  const url = new URL(path, origin);
  if (!path.startsWith("/api/") || url.origin !== origin || !url.pathname.startsWith("/api/")) {
    throw new Error(t("잘못된 API 주소예요."));
  }
  const headers: Record<string, string> = { Accept: "application/json", "Accept-Language": locale };
  if (options.guestDeletion) headers["X-Account-Type"] = "guest";
  if (options.creationKey) headers["Idempotency-Key"] = options.creationKey;
  if (token) headers.Authorization = "Bearer " + token;
  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const response = await fetch(url.href, {
    method: options.method,
    headers,
    body,
    redirect: "error",
    signal: options.signal ?? AbortSignal.timeout(30_000),
  });
  if (response.status === 204) return undefined as T;
  if (response.ok && options.expectedJsonStatus !== undefined && response.status !== options.expectedJsonStatus) {
    throw new ApiError(response.status, "INVALID_RESPONSE", t("서버 주소와 연결 상태를 확인해 주세요."));
  }
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ApiError(response.status, "INVALID_RESPONSE", t("서버 주소와 연결 상태를 확인해 주세요."));
  }
  if (!response.ok) {
    const error = (result as ApiErrorResponse | null)?.error;
    throw new ApiError(response.status, error?.code || "REQUEST_FAILED", error?.message ? t(error.message) : t("요청을 처리하지 못했어요."));
  }
  return result as T;
}
