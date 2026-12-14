import "server-only";
import { z } from "zod";
import { ApiError } from "@/server/http/errors";

export interface PublicQuery {
  profile?: string;
  q: string;
  page?: number;
  cursor?: string;
}

const recordId = z.string().min(1).max(128).refine(value => !value.includes("\0"));
const cursorSchema = z.object({
  version: z.literal(1),
  createdAt: z.iso.datetime({ precision: 6 }),
  userId: recordId,
  id: recordId,
  profile: z.string().nullable(),
  q: z.string(),
  page: z.int().min(2),
});

function invalidCursorError() {
  return new ApiError(400, "INVALID_QUERY", "공개 기록의 페이지 정보를 확인해 주세요.");
}

export function encodePublicFeedCursor(
  lastRecord: { createdAt: string; userId: string; id: string },
  { profile, q }: PublicQuery,
  nextPage: number,
) {
  const { createdAt, userId, id } = lastRecord;
  return Buffer.from(JSON.stringify({
    version: 1, createdAt, userId, id, profile: profile ?? null, q, page: nextPage,
  })).toString("base64url");
}

export function decodePublicFeedCursor({ cursor, profile, q, page }: PublicQuery) {
  if (cursor === undefined) return null;
  if (cursor.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw invalidCursorError();
  const bytes = Buffer.from(cursor, "base64url");
  if (bytes.toString("base64url") !== cursor) throw invalidCursorError();

  let payload: unknown;
  try {
    payload = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw invalidCursorError();
  }
  const parsed = cursorSchema.safeParse(payload);
  if (!parsed.success) throw invalidCursorError();
  const position = parsed.data;
  const matchesFeed = position.profile === (profile ?? null) && position.q === q;
  const matchesPage = page === undefined || page === position.page;
  if (!matchesFeed || !matchesPage) throw invalidCursorError();
  return position;
}
