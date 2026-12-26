export type ReportTarget =
  | { targetType: "profile"; targetUserId: string }
  | { targetType: "review" | "group_post"; targetUserId: string; targetId: string };

export const reasons = {
  abuse: "욕설·괴롭힘",
  privacy: "개인정보 노출",
  spam: "광고·도배",
  copyright: "저작권 침해",
  other: "기타",
};

export type ReportReason = keyof typeof reasons;

export function reportBody(target: ReportTarget, reason: ReportReason, details: string) {
  const message = details.trim();
  return { ...target, reason, details: message || undefined };
}

export interface OwnReport {
  id: string;
  targetType: ReportTarget["targetType"];
  reason: ReportReason;
  status: "pending" | "resolved" | "dismissed";
  createdAt: string;
}
