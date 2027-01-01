import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { authenticateMember } from "@/server/auth/authenticate";
import { requireCanContribute } from "@/server/moderation/restrictions";
import { ApiError } from "@/server/http/errors";

function adminIds() {
  const values = (process.env.MOVIEMO_ADMIN_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase());
  return new Set(values.filter((value) => z.uuid().safeParse(value).success));
}

export function isOperator(id: string) {
  return adminIds().has(id.toLowerCase());
}

export async function requireAdmin(request: Request) {
  const actor = await authenticateMember(request);
  if (actor.is_anonymous !== false || !isOperator(actor.id)) {
    throw new ApiError(403, "ADMIN_REQUIRED", "관리자 권한이 필요합니다.");
  }
  await requireCanContribute(actor.id);
  // 기존 신고 감사 로그와 같은 형식의 담당 코드만 기록한다.
  return "admin_" + createHash("sha256").update(actor.id).digest("hex").slice(0, 24);
}
