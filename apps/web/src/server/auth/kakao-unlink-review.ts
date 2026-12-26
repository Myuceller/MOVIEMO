import "server-only";
import { z } from "zod";
import type { DatabasePool } from "@/server/db/pool";

const reviewCommand = z.union([
  z.tuple([z.literal("--pending")]),
  z.tuple([z.uuid(), z.literal("--acknowledge")]),
]);

export async function reviewKakaoUnlinks(pool: DatabasePool, args: string[]) {
  const [target] = reviewCommand.parse(args);
  const client = await pool.connect();
  try {
    if (target === "--pending") {
      const pending = await client.query(
        `SELECT user_id, requested_at FROM moviemo.kakao_unlink_requests
         ORDER BY requested_at, user_id LIMIT 100`,
      );
      return pending.rows;
    }

    // 검토가 끝난 알림만 제거한다. 인증 정보와 무비모 계정에는 손대지 않는다.
    const acknowledged = await client.query(
      "DELETE FROM moviemo.kakao_unlink_requests WHERE user_id = $1 RETURNING user_id",
      [target],
    );
    return { acknowledged: acknowledged.rows.length === 1 };
  } finally {
    client.release();
  }
}
