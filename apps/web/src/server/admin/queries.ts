import "server-only";
import type { DatabaseClient } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";
import {
  pageSize,
  type AchievementAudience,
  type UserFilter,
  type UserOrder,
  type Users,
  type UserDetail,
} from "@/types/admin";

// 프로필 생성 시점과 현재 계정 유형을 기준으로 집계한다. 과거 병합 원본과 정리 중인 계정은 제외한다.
export const profiles = `
  SELECT p.user_id, p.display_name, p.created_at, p.equipped_title, u.is_anonymous IS TRUE AS guest
  FROM moviemo.profiles p
  JOIN auth.users u ON u.id::text = p.user_id
  WHERE u.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM moviemo.pending_account_cleanups c WHERE c.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM moviemo.archive_owners a WHERE a.user_id = p.user_id AND a.merged_into_user_id IS NOT NULL)`;

// 도전과제 표와 보유자 검색에 같은 한국 시간 경계를 사용한다.
export function periodStart(daysParameter: "$1" | "$6") {
  return `(((now() AT TIME ZONE 'Asia/Seoul')::date - (${daysParameter}::int - 1))::timestamp AT TIME ZONE 'Asia/Seoul')`;
}

interface UserQuery {
  search: string;
  filter: UserFilter;
  order: UserOrder;
  page: number;
  audience?: AchievementAudience;
}

const filters = {
  all: "true",
  members: "NOT guest",
  guests: "guest",
  empty: "records = 0",
  restricted: "restricted",
  reported: "pending > 0",
};
const orders = {
  newest: "joined DESC",
  records: "records DESC, joined DESC",
  recent: "latest DESC NULLS LAST, joined DESC",
};

export async function listUsers(client: DatabaseClient, query: UserQuery): Promise<Users> {
  const { audience } = query;
  const { rows } = await client.query<Users>(
    `
    WITH accounts AS (${profiles}), candidates AS (
      SELECT accounts.* FROM accounts
      WHERE CASE
        WHEN $4::text IS NULL THEN true
        WHEN $5 = 'equipped' THEN equipped_title = $4
        ELSE EXISTS (
          SELECT 1 FROM moviemo.user_achievements earned
          WHERE earned.user_id = accounts.user_id AND earned.title_id = $4
            AND ($5 = 'holders' OR earned.unlocked_at BETWEEN ${periodStart("$6")} AND now())
        )
      END
        AND ($1 = '' OR strpos(lower(display_name), lower($1)) > 0 OR accounts.user_id = $1)
    ), counts AS (
      SELECT l.user_id, count(*)::int records,
        count(*) FILTER (WHERE btrim(l.review, E' \\t\\n\\r') <> '')::int reviews, max(l.created_at) latest
      FROM moviemo.viewing_logs l JOIN candidates c USING(user_id) GROUP BY l.user_id
    ), directory AS (
      SELECT c.user_id id, c.display_name name, c.guest, c.created_at joined,
        coalesce(records,0) records, coalesce(reviews,0) reviews, latest,
        EXISTS (SELECT 1 FROM moviemo.contribution_restrictions r
          WHERE r.user_id = c.user_id AND r.expires_at > now()) restricted,
        (SELECT count(*)::int FROM moviemo.member_reports r
          WHERE r.target_user_id = c.user_id AND r.status = 'pending') pending
      FROM candidates c LEFT JOIN counts USING(user_id)
    ), filtered AS (SELECT * FROM directory WHERE ${filters[query.filter]})
    SELECT count(*)::int total, coalesce((SELECT json_agg(page_rows) FROM (
      SELECT * FROM filtered ORDER BY ${orders[query.order]}, id LIMIT $2 OFFSET $3
    ) page_rows), '[]') items FROM filtered`,
    [query.search, pageSize, (query.page - 1) * pageSize, audience?.id, audience?.mode, audience?.period],
  );
  return rows[0];
}

export async function userDetail(client: DatabaseClient, id: string): Promise<UserDetail> {
  const { rows } = await client.query<UserDetail>(
    `
    WITH accounts AS (${profiles})
    SELECT json_build_object('id', p.user_id, 'name', p.display_name, 'guest', p.guest, 'joined', p.created_at,
      'records', count(l.id), 'reviews', count(*) FILTER (WHERE btrim(l.review, E' \\t\\n\\r') <> ''),
      'latest', max(l.created_at)) profile, p.equipped_title title,
      count(DISTINCT l.movie_id)::int "uniqueMovies",
      (SELECT count(*)::int FROM moviemo.user_achievements WHERE user_id = $1) unlocked,
      (SELECT count(*)::int FROM moviemo.watchlist WHERE user_id = $1) saved,
      coalesce((SELECT json_agg(json_build_object('id', id, 'type', target_type, 'reason', reason,
        'created', created_at) ORDER BY created_at) FROM moviemo.member_reports
        WHERE target_user_id = $1 AND status = 'pending'), '[]') reports,
      coalesce((SELECT json_agg(json_build_object('id', case_id, 'expires', expires_at) ORDER BY expires_at)
        FROM moviemo.contribution_restrictions WHERE user_id = $1 AND expires_at > now()), '[]') restrictions
    FROM accounts p LEFT JOIN moviemo.viewing_logs l ON p.user_id = l.user_id
    WHERE p.user_id = $1 GROUP BY p.user_id, p.display_name, p.guest, p.created_at, p.equipped_title`,
    [id],
  );
  const user = rows[0];
  if (!user) throw new ApiError(404, "USER_NOT_FOUND", "프로필을 찾지 못했어요.");
  return {
    ...user,
    profile: { ...user.profile, restricted: user.restrictions.length > 0, pending: user.reports.length },
  };
}
