import "server-only";
import type { DatabaseClient, DatabasePool } from "@/server/db/pool";
import type { PublicProfile } from "@/types/public-social";
import type { PublicQuery } from "./public-feed-cursor";

type ProfileCounts = Pick<PublicProfile, "ratedCount" | "reviewCount">;
interface ProfileStatsRow {
  id: string;
  displayName: string;
  shareRatings: boolean;
  shareReviews: boolean;
  revision: string | null;
  updatedAt: string | null;
  counts: ProfileCounts;
}

// 검색 조건별 최대 10명의 숫자와 버전만 보관한다. 매 요청의 공개 여부와 닉네임은 DB에서 읽는다.
const MAX_CACHED_DIRECTORIES = 64;
const directoriesByPool = new WeakMap<DatabasePool, Map<string, string>>();

const READ_PUBLIC_PROFILES = `SELECT directory.user_id AS id, directory.display_name AS "displayName",
    directory.share_ratings AS "shareRatings", directory.share_reviews AS "shareReviews",
    owner.revision::text AS revision, owner.updated_at::text AS "updatedAt",
    COALESCE(cached.counts, (
      SELECT jsonb_build_object(
        'ratedCount', count(*) FILTER (WHERE movie_rank = 1 AND rating_tenths IS NOT NULL),
        'reviewCount', count(*) FILTER (WHERE has_review)
      )
      FROM (
        SELECT rating_tenths, btrim(review) <> '' AS has_review,
          row_number() OVER (PARTITION BY movie_id ORDER BY created_at DESC, position DESC) AS movie_rank
        FROM moviemo.viewing_logs WHERE user_id = directory.user_id
      ) AS movie_history
    )) AS counts
  FROM (
    SELECT user_id, display_name, share_ratings, share_reviews FROM moviemo.profiles
    WHERE collection_visibility = 'public' AND ($1::text IS NULL OR user_id = $1)
      AND strpos(lower(display_name), lower($2)) > 0
      AND NOT moviemo.members_blocked($4, user_id)
    ORDER BY display_name, user_id LIMIT 10
  ) AS directory
  LEFT JOIN moviemo.archive_owners AS owner ON owner.user_id = directory.user_id
  LEFT JOIN jsonb_to_recordset($3::jsonb)
    AS cached(id text, revision bigint, "updatedAt" timestamptz, counts jsonb)
    ON cached.id = directory.user_id AND cached.revision IS NOT DISTINCT FROM owner.revision
      AND cached."updatedAt" IS NOT DISTINCT FROM owner.updated_at
  ORDER BY directory.display_name, directory.user_id`;

export async function readPublicProfiles(
  client: DatabaseClient,
  pool: DatabasePool,
  { profile, q }: PublicQuery,
  viewerId: string | null,
): Promise<PublicProfile[]> {
  // 일반 피드에는 기록 작성자 외에 별도 회원 명단을 싣지 않는다.
  if (!profile && !q) return [];

  let directories = directoriesByPool.get(pool);
  if (!directories) {
    directories = new Map();
    directoriesByPool.set(pool, directories);
  }
  const key = JSON.stringify([profile ?? null, q]);
  const { rows } = await client.query<ProfileStatsRow>(READ_PUBLIC_PROFILES, [
    profile ?? null, q, directories.get(key) ?? "[]", viewerId,
  ]);

  directories.delete(key);
  if (rows.length) {
    const cachedStats = rows.map(({ id, revision, updatedAt, counts }) => ({ id, revision, updatedAt, counts }));
    directories.set(key, JSON.stringify(cachedStats));
    if (directories.size > MAX_CACHED_DIRECTORIES) {
      const oldestKey = directories.keys().next().value;
      if (oldestKey !== undefined) directories.delete(oldestKey);
    }
  }
  // 공개 설정만 바꾸면 보관함 버전은 그대로다. 캐시한 통계에도 매번 현재 공개 설정을 적용한다.
  return rows.map(({ id, displayName, counts, shareRatings, shareReviews }) => ({
    id, displayName,
    ratedCount: shareRatings ? counts.ratedCount : 0,
    reviewCount: shareReviews ? counts.reviewCount : 0,
    ...(!shareRatings && { shareRatings: false }),
    ...(!shareReviews && { shareReviews: false }),
  }));
}
