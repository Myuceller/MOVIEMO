import { isAchievementId } from "@/lib/achievements";
import { z } from "zod";
import { requireAdmin, isOperator } from "@/server/admin/access";
import { listUsers, userDetail } from "@/server/admin/queries";
import { overview, titleStats } from "@/server/admin/statistics";
import { readJsonBody } from "@/server/archive/schema";
import { getDatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError, errorResponse } from "@/server/http/errors";
import { runModerationCommand } from "@/server/moderation/operator";

export const runtime = "nodejs";
const period = z.union([z.literal(7), z.literal(30), z.literal(90)]);
const querySchema = z.discriminatedUnion("view", [
  z.strictObject({ view: z.literal("overview"), period }),
  z.strictObject({ view: z.literal("titles"), period }),
  z.strictObject({ view: z.literal("user"), id: z.uuid() }),
  z.strictObject({
    view: z.literal("users"),
    search: z.string().trim().max(80),
    filter: z.enum(["all", "members", "guests", "empty", "restricted", "reported"]),
    order: z.enum(["newest", "records", "recent"]),
    audience: z
      .strictObject({
        id: z.string().refine(isAchievementId),
        mode: z.enum(["holders", "equipped", "recent"]),
        period,
      })
      .optional(),
    page: z.number().int().min(1).max(1000000),
  }),
]);

async function readPanel(client: DatabaseClient, query: z.infer<typeof querySchema>) {
  await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
  switch (query.view) {
    case "overview":
      return overview(client, query.period);
    case "titles":
      return titleStats(client, query.period);
    case "user":
      return userDetail(client, query.id);
    case "users":
      return listUsers(client, query);
  }
}

const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };

// 검색어와 회원 ID가 URL이나 접근 로그에 남지 않도록 조회 조건은 본문으로 받는다.
export async function POST(request: Request) {
  try {
    const operator = await requireAdmin(request);
    const query = await readJsonBody(request, querySchema, 2048);
    const data = await inTransaction(getDatabasePool(), (client) => readPanel(client, query));
    console.info("admin_read", operator, query.view);
    return Response.json(data, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

const decision = z.strictObject({
  userId: z.uuid(),
  caseId: z.uuid(),
  action: z.enum(["restrict", "restore"]),
  confirmed: z.literal(true),
});

export async function PATCH(request: Request) {
  try {
    const operator = await requireAdmin(request);
    const { userId, caseId, action } = await readJsonBody(request, decision, 1024);
    if (isOperator(userId)) throw new ApiError(403, "ADMIN_TARGET", "관리자 계정은 변경할 수 없습니다.");
    const pool = getDatabasePool();
    const user = await inTransaction(pool, (client) => userDetail(client, userId));
    const targets = action === "restrict" ? user.reports : user.restrictions;
    if (!targets.some((item) => item.id === caseId)) {
      throw new ApiError(409, "CASE_CHANGED", "처리 상태가 변경됐어요. 새로고침해 주세요.");
    }
    // 기존 운영 도구가 처리 상태를 다시 확인하고 감사 기록과 결정을 한 트랜잭션으로 저장한다.
    await runModerationCommand(pool, operator, [action, caseId, "--apply"]);
    return Response.json({ applied: true }, { headers });
  } catch (error) {
    return errorResponse(error);
  }
}
