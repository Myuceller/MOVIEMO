import "server-only";
import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import { initialProfileName } from "@/lib/profile-name";
import { getDatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { CAN_SHARE_LIST_WITH_GROUP_SQL } from "@/server/film-lists/visibility";
import { ApiError } from "@/server/http/errors";
import { CAN_VIEW_COLLECTION_SQL } from "@/server/social/collection-visibility";

const identifier = z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/);
const reportFields = {
  targetUserId: identifier,
  reason: z.enum(["abuse", "privacy", "spam", "copyright", "other"]),
  details: z.string().trim().max(500).refine(text => !text.includes("\0")).optional(),
};
export const reportSchema = z.discriminatedUnion("targetType", [
  z.strictObject({ ...reportFields, targetType: z.literal("profile") }),
  z.strictObject({ ...reportFields, targetType: z.literal("review"), targetId: identifier }),
  z.strictObject({ ...reportFields, targetType: z.literal("group_post"), targetId: z.uuid().toLowerCase() }),
]);
type ReportInput = z.infer<typeof reportSchema>;

async function requireVisibleTarget(client: DatabaseClient, reporterId: string, report: ReportInput) {
  const ids = [reporterId, report.targetUserId];
  const visibility = {
    profile: `SELECT 1 FROM moviemo.profiles p
      WHERE p.user_id = $2 AND NOT moviemo.members_blocked($1, p.user_id)`,
    review: `SELECT 1 FROM moviemo.viewing_logs v JOIN moviemo.profiles p ON p.user_id = v.user_id
      WHERE p.user_id = $2 AND v.id = $3 AND p.share_reviews AND ${CAN_VIEW_COLLECTION_SQL}
        AND NOT moviemo.members_blocked($1, p.user_id)`,
    group_post: `SELECT 1 FROM moviemo.group_shares s
      JOIN moviemo.group_members m ON m.group_id = s.group_id
      LEFT JOIN moviemo.film_lists l ON l.id = s.list_id AND l.owner_id = s.author_id
      WHERE m.user_id = $1 AND m.status = 'member' AND s.author_id = $2 AND s.id = $3
        AND s.movie_category IS DISTINCT FROM 'watchlist'
        AND (s.list_id IS NULL OR ${CAN_SHARE_LIST_WITH_GROUP_SQL})
        AND NOT moviemo.members_blocked($1, s.author_id)`,
  };
  if (report.targetType !== "profile") ids.push(report.targetId);
  const target = await client.query(visibility[report.targetType], ids);
  if (!target.rows.length) {
    throw new ApiError(404, "REPORT_TARGET_NOT_FOUND", "신고할 대상을 찾을 수 없어요.");
  }
}

export async function submitReport(actor: Pick<User, "id" | "user_metadata">, report: ReportInput) {
  if (actor.id === report.targetUserId) {
    throw new ApiError(400, "SELF_REPORT", "자신이나 자신의 글을 신고할 수 없어요.");
  }
  const targetId = report.targetType === "profile" ? "" : report.targetId;
  const target = [actor.id, report.targetUserId, report.targetType, targetId];

  return inTransaction(getDatabasePool(), async client => {
    await client.query(
      "INSERT INTO moviemo.profiles (user_id, display_name) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING",
      [actor.id, initialProfileName(actor.id, actor.user_metadata?.display_name)],
    );
    // 같은 회원의 동시 접수를 직렬화해 시간당 제한과 중복 검사를 함께 보장한다.
    await client.query("SELECT 1 FROM moviemo.profiles WHERE user_id = $1 FOR NO KEY UPDATE", [actor.id]);
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM moviemo.member_reports WHERE reporter_id = $1 AND target_user_id = $2
        AND target_type = $3 AND target_id = $4 AND status = 'pending'`,
      target,
    );
    if (existing.rows.length) return { id: existing.rows[0].id, created: false };

    const recent = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM moviemo.member_reports
        WHERE reporter_id = $1 AND created_at > now() - interval '1 hour'`,
      [actor.id],
    );
    if (recent.rows[0].count >= 10) {
      throw new ApiError(429, "REPORT_RATE_LIMIT", "한 시간에 10건까지 신고할 수 있어요. 잠시 후 다시 시도해 주세요.");
    }

    await requireVisibleTarget(client, actor.id, report);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO moviemo.member_reports (reporter_id, target_user_id, target_type, target_id, reason, details)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [...target, report.reason, report.details ?? ""],
    );
    return { id: inserted.rows[0].id, created: true };
  });
}

export async function listOwnReports(reporterId: string) {
  const client = await getDatabasePool().connect();
  try {
    const { rows } = await client.query(
      `SELECT id, target_type AS "targetType", reason, status, created_at AS "createdAt", decided_at AS "decidedAt"
       FROM moviemo.member_reports WHERE reporter_id = $1 ORDER BY created_at DESC, id LIMIT 50`,
      [reporterId],
    );
    return rows;
  } finally {
    client.release();
  }
}
