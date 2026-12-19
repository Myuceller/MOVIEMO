import "server-only";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";

/**
 * 이미 프로필에 쓰이는 닉네임인지 확인한다. 대소문자와 앞뒤 공백은 같은 이름으로 본다.
 * 아직 프로필이 만들어지지 않은 가입 대기 계정의 닉네임은 알 수 없다.
 */
export function createNicknameChecker(getPool: () => DatabasePool = getDatabasePool) {
  return async function isNicknameAvailable(nickname: string): Promise<boolean> {
    const client = await getPool().connect();
    try {
      const { rows } = await client.query(
        "SELECT 1 FROM scenelog.profiles WHERE lower(btrim(display_name)) = lower(btrim($1)) LIMIT 1",
        [nickname],
      );
      return rows.length === 0;
    } finally {
      client.release();
    }
  };
}

export const isNicknameAvailable = createNicknameChecker();

export const NICKNAME_UNIQUE_INDEX = "profiles_display_name_unique_idx";

/** 닉네임 고유 인덱스에 걸린 오류인지 확인한다. 다른 고유 제약 오류와 구분한다. */
export function isNicknameConflict(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, constraint } = error as { code?: unknown; constraint?: unknown };
  return code === "23505" && constraint === NICKNAME_UNIQUE_INDEX;
}
