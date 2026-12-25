import "server-only";
import { getDatabasePool } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";

export async function requireCanContribute(userId: string) {
  const client = await getDatabasePool().connect();
  try {
    const restriction = await client.query(
      "SELECT 1 FROM moviemo.contribution_restrictions WHERE user_id = $1 AND expires_at > now() LIMIT 1",
      [userId],
    );
    if (restriction.rows.length) {
      throw new ApiError(403, "ACCOUNT_RESTRICTED", "일시적으로 작성이 제한됐어요. 이의가 있으면 고객지원으로 문의해 주세요.");
    }
  } finally {
    client.release();
  }
}
