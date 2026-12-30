import "server-only";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";
import { decodePublicFeedCursor, encodePublicFeedCursor, type PublicQuery } from "./public-feed-cursor";
import { readPublicProfiles } from "./public-profile-stats";
import { sharedRecordFieldsSql } from "./collection-visibility";
import { avatarUrl } from "@/server/supabase/storage";
import { findAchievement } from "@/lib/achievements";
import type { PublicSocial } from "@/types/public-social";
import { filterSharedRecord } from "@/server/moderation/content-filter";
import type { SocialRecord } from "@moviemo/types";

type RecordRow = Omit<SocialRecord, "avatarUrl" | "rating"> & { avatarPath: string | null; rating: string | number | null };
const PAGE_SIZE = 10;

function getRecordWindow(cursor: ReturnType<typeof decodePublicFeedCursor>, page: number) {
  if (cursor) {
    // 인덱스를 마지막 기록의 시각부터 읽고, 같은 시각의 기록은 회원·기록 ID로 구분한다.
    return {
      afterRecord: `AND l.created_at <= $5::timestamptz
        AND (l.created_at < $5::timestamptz OR l.user_id > $6 OR (l.user_id = $6 AND l.id < $7))`,
      offset: "",
      values: [cursor.createdAt, cursor.userId, cursor.id],
    };
  }
  if (page > 1) return { afterRecord: "", offset: "OFFSET $5", values: [(page - 1) * PAGE_SIZE] };
  return { afterRecord: "", offset: "", values: [] };
}

/** Public reads never create an identity or reuse the private archive API. */
export function createPublicReader(getPool: () => DatabasePool = getDatabasePool) {
  return async function read(query: PublicQuery, viewerId: string | null = null): Promise<PublicSocial> {
    const { profile, q } = query;
    const cursor = decodePublicFeedCursor(query);
    const page = cursor?.page ?? query.page ?? 1;
    const recordWindow = getRecordWindow(cursor, page);
    try {
      const pool = getPool();
      const client = await pool.connect();
      try {
        const profiles = await readPublicProfiles(client, pool, query, viewerId);
        if (profile && !profiles.length) throw new ApiError(404, "PUBLIC_PROFILE_NOT_FOUND", "공개된 기록을 찾을 수 없습니다.");
        // Recheck visibility in the records query to cover privacy changes
        // between these reads. Never include friends-only or private records.
        const { rows } = await client.query<RecordRow>(`SELECT l.id, l.user_id AS "userId", p.display_name AS "displayName",
          p.avatar_path AS "avatarPath", p.equipped_title AS "equippedTitle", m.metadata AS movie,
          ${sharedRecordFieldsSql("public")},
          to_char(l.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
          FROM moviemo.viewing_logs l JOIN moviemo.profiles p ON p.user_id = l.user_id
          JOIN moviemo.archive_movies m ON m.user_id = l.user_id AND m.movie_id = l.movie_id
          WHERE p.collection_visibility = 'public' AND ($1::text IS NULL OR p.user_id = $1)
          AND strpos(lower(p.display_name), lower($2)) > 0
          AND NOT moviemo.members_blocked($4, p.user_id)
          ${recordWindow.afterRecord}
          ORDER BY l.created_at DESC, l.user_id, l.id DESC LIMIT $3 ${recordWindow.offset}`,
        [profile ?? null, q, PAGE_SIZE + 1, viewerId, ...recordWindow.values]);

        const pageRows = rows.slice(0, PAGE_SIZE);
        const hasNext = rows.length > PAGE_SIZE;
        const nextCursor = hasNext ? encodePublicFeedCursor(pageRows[PAGE_SIZE - 1], query, page + 1) : null;
        const records = pageRows.map(({ avatarPath, rating, ...record }) => filterSharedRecord({
          ...record,
          createdAt: new Date(record.createdAt).toISOString(),
          equippedTitle: findAchievement(record.equippedTitle).id,
          avatarUrl: avatarUrl(avatarPath),
          rating: rating === null ? null : Number(rating),
        }));
        return { profiles, records, page, hasNext, nextCursor };
      } finally { client.release(); }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "PUBLIC_RECORDS_UNAVAILABLE", "공개 기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    }
  };
}
export const readPublicSocial = createPublicReader();
