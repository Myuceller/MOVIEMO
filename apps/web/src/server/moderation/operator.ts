import "server-only";
import { z } from "zod";
import type { DatabaseClient, DatabasePool } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { CAN_SHARE_LIST_WITH_GROUP_SQL } from "@/server/film-lists/visibility";

const operatorId = z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/);
const caseId = z.uuid();
const apply = z.literal("--apply");
const command = z.union([
  z.tuple([z.enum(["pending", "restrictions"])]),
  z.tuple([z.literal("inspect"), caseId]),
  z.tuple([z.enum(["resolve", "dismiss", "restrict", "restore"]), caseId, apply]),
  z.tuple([z.literal("purge"), apply]),
]);

async function inspectReport(client: DatabaseClient, id: string) {
  // 신고 시점의 원문을 복제하지 않는다. 삭제했거나 나만 보기로 바꾼 내용은 표시하지 않는다.
  const result = await client.query(
    `SELECT r.id, r.target_type, r.target_user_id, r.target_id, r.reason, r.details, r.created_at,
            p.display_name, p.avatar_path, v.review, s.note, l.title AS list_title
     FROM moviemo.member_reports r
     JOIN moviemo.profiles p ON p.user_id = r.target_user_id
     LEFT JOIN moviemo.viewing_logs v ON r.target_type = 'review'
       AND v.user_id = r.target_user_id AND v.id = r.target_id AND p.collection_visibility <> 'private'
       AND p.share_reviews
     LEFT JOIN moviemo.group_shares s ON s.id = CASE WHEN r.target_type = 'group_post' THEN r.target_id::uuid END
       AND s.author_id = r.target_user_id
     LEFT JOIN moviemo.film_lists l ON l.id = s.list_id AND l.owner_id = s.author_id AND ${CAN_SHARE_LIST_WITH_GROUP_SQL}
     WHERE r.id = $1 AND r.status = 'pending'`,
    [id],
  );
  if (!result.rows.length) throw new Error("신고를 찾을 수 없습니다.");
  return result.rows[0];
}

async function decideReport(client: DatabaseClient, id: string, action: "resolve" | "dismiss" | "restrict") {
  const { rows } = await client.query<{ target_user_id: string }>(
    `UPDATE moviemo.member_reports SET status = $2, details = '', decided_at = now()
     WHERE id = $1 AND status = 'pending' RETURNING target_user_id`,
    [id, action === "dismiss" ? "dismissed" : "resolved"],
  );
  if (!rows.length) throw new Error("처리 대기 중인 신고가 없습니다.");
  if (action === "restrict") {
    const restriction = await client.query(
      `INSERT INTO moviemo.contribution_restrictions (case_id, user_id, expires_at)
       VALUES ($1, $2, now() + interval '168 hours') RETURNING case_id, expires_at`,
      [id, rows[0].target_user_id],
    );
    return restriction.rows[0];
  }
  return { id, action };
}

async function purgeExpiredData(client: DatabaseClient) {
  await client.query("DELETE FROM moviemo.contribution_restrictions WHERE expires_at <= now()");
  await client.query("DELETE FROM moviemo.member_reports WHERE decided_at <= now() - interval '90 days'");
  await client.query("DELETE FROM moviemo.moderation_actions WHERE created_at <= now() - interval '90 days'");
  return { action: "purge" };
}

export async function runModerationCommand(pool: DatabasePool, operator: string | undefined, args: string[]) {
  const actor = operatorId.parse(operator);
  const [action, id] = command.parse(args);
  return inTransaction(pool, async client => {
    await client.query(
      "INSERT INTO moviemo.moderation_actions (operator_id, action, case_id) VALUES ($1, $2, $3)",
      [actor, action, action === "purge" ? null : id ?? null],
    );
    switch (action) {
      case "pending":
        return (await client.query(
          `SELECT id, target_type, reason, created_at FROM moviemo.member_reports
           WHERE status = 'pending' ORDER BY created_at, id LIMIT 50`,
        )).rows;
      case "restrictions":
        return (await client.query(
          `SELECT case_id, user_id, expires_at FROM moviemo.contribution_restrictions
           WHERE expires_at > now() ORDER BY expires_at`,
        )).rows;
      case "inspect":
        return inspectReport(client, id);
      case "resolve":
      case "dismiss":
      case "restrict":
        return decideReport(client, id, action);
      case "restore": {
        const restored = await client.query(
          "DELETE FROM moviemo.contribution_restrictions WHERE case_id = $1 AND expires_at > now() RETURNING case_id",
          [id],
        );
        if (!restored.rows.length) throw new Error("활성 상태인 제한이 없습니다.");
        return restored.rows[0];
      }
      case "purge":
        return purgeExpiredData(client);
    }
  });
}
