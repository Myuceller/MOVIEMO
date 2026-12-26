import "server-only";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";

const numericId = z.string().regex(/^[1-9]\d{0,19}$/);
const unlinkEvent = z.strictObject({
  app_id: numericId,
  user_id: numericId,
  referrer_type: z.enum([
    "ACCOUNT_DELETE", "FORCED_ACCOUNT_DELETE", "UNLINK_FROM_ADMIN", "UNLINK_FROM_APPS", "INCOMPLETE_SIGN_UP",
  ]),
  group_user_token: z.string().min(1).optional(),
});
const maxBodyBytes = 4096;
const respond = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

function hasValidAdminKey(request: Request, key: string) {
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("KakaoAK " + key);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readUnlinkForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBodyBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const encoded = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
    const form = new URLSearchParams(encoded);
    for (const key of form.keys()) {
      if (form.getAll(key).length !== 1) return null;
    }
    const event = unlinkEvent.safeParse(Object.fromEntries(form));
    return event.success ? event.data : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function queueKakaoUnlinkReview(providerId: string, pool: DatabasePool = getDatabasePool()) {
  const client = await pool.connect();
  try {
    // 사용자 편집이 가능한 메타데이터 대신 Supabase가 연결한 신원만 대조한다.
    await client.query(
      `INSERT INTO moviemo.kakao_unlink_requests (user_id)
       SELECT u.id FROM auth.identities i
       JOIN auth.users u ON u.id = i.user_id
       WHERE i.provider = 'kakao' AND i.provider_id = $1
         AND u.deleted_at IS NULL AND u.is_anonymous IS NOT TRUE
       ON CONFLICT (user_id) DO NOTHING`,
      [providerId],
    );
  } finally {
    client.release();
  }
}

type AfterResponse = (operation: () => Promise<void>) => void;

export function createKakaoUnlinkHandler(afterResponse: AfterResponse, enqueue = queueKakaoUnlinkReview) {
  return async function POST(request: Request) {
    const key = process.env.KAKAO_ADMIN_KEY?.trim();
    const appId = numericId.safeParse(process.env.KAKAO_APP_ID?.trim());
    if (!key || !appId.success) return respond(503);
    if (!hasValidAdminKey(request, key)) return respond(401);
    const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (contentType !== "application/x-www-form-urlencoded") return respond(415);
    const event = await readUnlinkForm(request);
    if (!event) return respond(400);
    if (event.app_id !== appId.data) return respond(403);

    // 유효한 웹훅에는 DB 연결 지연이나 미가입 여부와 관계없이 3초 안에 응답한다.
    const providerId = event.user_id;
    afterResponse(async () => {
      try {
        await enqueue(providerId);
      } catch {
        console.error("카카오 연결 해제 검토 대기열 저장 실패");
      }
    });
    return respond(200);
  };
}
