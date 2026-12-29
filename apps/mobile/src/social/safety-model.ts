import { defineMessage } from "@moviemo/i18n";

export type ReportTarget =
  | { targetType: "profile"; targetUserId: string }
  | { targetType: "review" | "group_post"; targetUserId: string; targetId: string };

export const reasons = {
  abuse: defineMessage("욕설·괴롭힘"),
  privacy: defineMessage("개인정보 노출"),
  spam: defineMessage("광고·도배"),
  copyright: defineMessage("저작권 침해"),
  other: defineMessage("기타"),
};

export type ReportReason = keyof typeof reasons;

export function isBlockedMemberProfile(route: { name: string; params?: object }, blockedMemberId: string) {
  if (route.name !== "MemberProfile" || !route.params || !("id" in route.params)) return false;
  return route.params.id === blockedMemberId;
}

export function reportDate(createdAt: string) {
  return createdAt.slice(0, 10);
}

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
