import { memberAuthorization, publishSocialUpdate } from "./social";

export type ReportTarget =
  | { targetType: "profile"; targetUserId: string }
  | { targetType: "review" | "group_post"; targetUserId: string; targetId: string };

export const reasonLabels = {
  abuse: "괴롭힘·혐오·부적절한 내용",
  privacy: "개인정보 노출",
  spam: "스팸·사기",
  copyright: "저작권 침해",
  other: "기타",
};
export type ReportReason = keyof typeof reasonLabels;
export interface BlockedMember { userId: string; displayName: string }
export interface ReportSummary {
  id: string;
  reason: ReportReason;
  targetType: ReportTarget["targetType"];
  status: "pending" | "resolved" | "dismissed";
  createdAt: string;
}

async function safetyRequest<T>(
  viewerId: string,
  path: "/api/blocks" | "/api/reports",
  options: { method: "POST" | "DELETE"; body: unknown } | { method: "GET"; signal: AbortSignal },
): Promise<T> {
  const authorization = await memberAuthorization(viewerId);
  const response = await fetch(path, {
    method: options.method,
    cache: "no-store",
    headers: { ...authorization, "Content-Type": "application/json" },
    ...(options.method === "GET" ? { signal: options.signal } : { body: JSON.stringify(options.body) }),
  });
  const result = response.status === 204 ? undefined : await response.json();
  if (!response.ok) throw new Error(result?.error?.message ?? "요청을 처리하지 못했어요. 다시 시도해 주세요.");
  return result;
}

export function reportContent(viewerId: string, target: ReportTarget, reason: ReportReason, details: string) {
  return safetyRequest<{ id: string }>(viewerId, "/api/reports", {
    method: "POST",
    body: { ...target, reason, ...(details.trim() && { details: details.trim() }) },
  });
}

export async function changeMemberBlock(viewerId: string, userId: string, action: "block" | "unblock") {
  await safetyRequest<void>(viewerId, "/api/blocks", {
    method: action === "block" ? "POST" : "DELETE",
    body: { userId },
  });
  publishSocialUpdate(viewerId);
}

export function readBlocks(viewerId: string, signal: AbortSignal) {
  return safetyRequest<{ blocks: BlockedMember[] }>(viewerId, "/api/blocks", { method: "GET", signal });
}

export function readReports(viewerId: string, signal: AbortSignal) {
  return safetyRequest<{ reports: ReportSummary[] }>(viewerId, "/api/reports", { method: "GET", signal });
}
