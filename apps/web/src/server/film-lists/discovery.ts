import "server-only";
import { LIST_PREVIEW_SIZE } from "@/lib/list-preview";
import { initialProfileName } from "@/lib/profile-name";
import { getDatabasePool, type DatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import { requireShareableList } from "@/server/moderation/content-filter";
import type { FilmListContent } from "@/types/film-list";
import type { DiscoveryOverview } from "@/types/list-discovery";
import type { CuratedList } from "./curated";
import {
  discoveryDetail,
  discoveryOverview,
  previewSource,
  type DiscoveryPreview,
  type DiscoverySource,
  type ViewerProgress,
} from "./discovery-progress";
import { filmListIdSchema } from "./schema";

const MEMBER_PREVIEW_COUNT = 24;
const GUEST: ViewerProgress = { ratings: new Map(), savedIds: new Set() };
const VISIBLE_PUBLICATION = `l.visibility = 'public'
  AND jsonb_array_length(l.items) > 0
  AND NOT moviemo.members_blocked($1, l.owner_id)`;

function missingList() {
  return new ApiError(404, "DISCOVERY_LIST_NOT_FOUND", "리스트가 없거나 볼 수 있는 권한이 없어요.");
}

function requireMemberListId(listId: string) {
  if (!filmListIdSchema.safeParse(listId).success) throw missingList();
}

interface ProgressRow {
  ratings: Record<string, number | null>;
  savedIds: string[];
}

async function readViewerProgress(
  client: DatabaseClient,
  userId: string | null,
  list?: DiscoverySource,
): Promise<ViewerProgress> {
  if (!userId) return GUEST;
  // 상세 화면은 해당 작품으로만 좁힌다. 별점과 북마크는 한 번에 읽는다.
  const movieIds = list?.items.map(item => item.movie.id) ?? null;
  const { rows: [progress] } = await client.query<ProgressRow>(
    `WITH latest AS (
       SELECT DISTINCT ON (movie_id) movie_id, rating_tenths
       FROM moviemo.viewing_logs
       WHERE user_id = $1 AND ($2::text[] IS NULL OR movie_id = ANY($2))
       ORDER BY movie_id, created_at DESC, position DESC
     )
     SELECT COALESCE(jsonb_object_agg(movie_id, rating_tenths / 10.0), '{}'::jsonb) AS ratings,
       ARRAY(
         SELECT COALESCE(curated_id, member_list_id::text) AS id
         FROM moviemo.list_bookmarks
         WHERE user_id = $1
         ORDER BY saved_at DESC, id
       ) AS "savedIds"
     FROM latest`,
    [userId, movieIds],
  );
  return {
    ratings: new Map(Object.entries(progress.ratings)),
    savedIds: new Set(progress.savedIds),
  };
}

async function readMemberPreviews(client: DatabaseClient, viewerId: string | null, limit: number) {
  // 최근 목록 밖의 북마크도 조회한다. 카드에는 전체 메모와 영화 상세 정보를 전송하지 않는다.
  const { rows } = await client.query<DiscoveryPreview & { recent: boolean }>(
    `WITH recent AS (
       SELECT pub.list_id FROM moviemo.list_publications pub
       JOIN moviemo.film_lists l ON l.id = pub.list_id
       WHERE l.owner_id IS DISTINCT FROM $1 AND ${VISIBLE_PUBLICATION}
       ORDER BY pub.listed_at DESC, pub.list_id LIMIT $2
     ), candidates AS (
       SELECT list_id FROM recent
       UNION
       SELECT member_list_id FROM moviemo.list_bookmarks
       WHERE user_id = $1 AND member_list_id IS NOT NULL
     )
     SELECT l.id, 'member' AS kind, l.title, l.description, p.display_name AS "ownerName",
       recent.list_id IS NOT NULL AS recent,
       ARRAY(SELECT item->'movie'->>'id' FROM jsonb_array_elements(l.items) item) AS "movieIds",
       (SELECT jsonb_agg(jsonb_build_object(
          'id', movie->>'id', 'title', movie->>'title', 'poster', movie->>'poster'
        ) ORDER BY position)
        FROM jsonb_path_query(l.items, '$[0 to 3].movie')
          WITH ORDINALITY AS covers(movie, position)) AS posters
     FROM candidates
     JOIN moviemo.list_publications pub USING (list_id)
     JOIN moviemo.film_lists l ON l.id = pub.list_id
     JOIN moviemo.profiles p ON p.user_id = l.owner_id
     LEFT JOIN recent ON recent.list_id = pub.list_id
     WHERE ${VISIBLE_PUBLICATION}
     ORDER BY pub.listed_at DESC, pub.list_id`,
    [viewerId, limit],
  );
  return rows;
}

async function readMemberList(client: DatabaseClient, viewerId: string | null, listId: string) {
  const { rows: [list] } = await client.query<DiscoverySource>(
    `SELECT l.id, 'member' AS kind, l.title, l.description, l.items,
         l.owner_id AS "ownerId", p.display_name AS "ownerName"
       FROM moviemo.list_publications pub JOIN moviemo.film_lists l ON l.id = pub.list_id
       JOIN moviemo.profiles p ON p.user_id = l.owner_id
       WHERE pub.list_id = $2 AND ${VISIBLE_PUBLICATION}`,
    [viewerId, listId],
  );
  if (!list) throw missingList();
  return list;
}

async function updatePublication(
  client: DatabaseClient,
  userId: string,
  listId: string,
  listed: boolean,
  revision: number,
) {
  // 기존 링크 공개와 별도 동의다. 게시 직전 소유자와 확인한 버전을 다시 검증한다.
  const { rows: [list] } = await client.query<FilmListContent & { revision: number }>(
    `SELECT revision, title, description, visibility, items FROM moviemo.film_lists
       WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
    [listId, userId],
  );
  if (!list) throw missingList();
  if (!listed) {
    await client.query("DELETE FROM moviemo.list_publications WHERE list_id = $1", [listId]);
    return;
  }
  if (list.revision !== revision) {
    throw new ApiError(409, "LIST_CONFLICT", "리스트가 변경되었어요. 다시 열어 확인해 주세요.");
  }
  if (list.visibility !== "public" || !list.items.length) {
    throw new ApiError(409, "LIST_NOT_PUBLIC", "영화가 있는 전체 공개 리스트만 소개할 수 있어요.");
  }
  requireShareableList(list);
  await client.query(
    "INSERT INTO moviemo.list_publications(list_id) VALUES ($1) ON CONFLICT DO NOTHING",
    [listId],
  );
}

async function updateBookmark(
  client: DatabaseClient,
  userId: string,
  listId: string,
  isCurated: boolean,
  saved: boolean,
) {
  const keys = [userId, isCurated ? listId : null, isCurated ? null : listId];
  if (!saved) {
    await client.query(
      `DELETE FROM moviemo.list_bookmarks
         WHERE user_id = $1 AND (curated_id = $2 OR member_list_id = $3)`,
      keys,
    );
    return;
  }
  if (!isCurated) {
    const { rows } = await client.query(
      `SELECT pub.list_id FROM moviemo.list_publications pub
         JOIN moviemo.film_lists l ON l.id = pub.list_id
         WHERE pub.list_id = $2 AND ${VISIBLE_PUBLICATION}
         FOR KEY SHARE OF pub`,
      [userId, listId],
    );
    if (!rows.length) throw missingList();
  }
  await client.query(
    "INSERT INTO moviemo.profiles(user_id, display_name) VALUES ($1,$2) ON CONFLICT DO NOTHING",
    [userId, initialProfileName(userId, undefined)],
  );
  await client.query(
    `INSERT INTO moviemo.list_bookmarks(user_id, curated_id, member_list_id)
       VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
    keys,
  );
}

export function createDiscoveryRepository(
  catalog: readonly CuratedList[],
  getPool: () => DatabasePool = getDatabasePool,
) {
  const curated = new Map(catalog.map(list => [list.id, { ...list, ownerName: "무비모" }]));
  const curatedPreviews = Array.from(curated.values(), previewSource);

  async function query<T>(mode: "read" | "write", operation: (client: DatabaseClient) => Promise<T>) {
    try {
      const pool = getPool();
      if (mode === "write") return await inTransaction(pool, operation);
      const client = await pool.connect();
      try {
        return await operation(client);
      } finally {
        client.release();
      }
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "DISCOVERY_UNAVAILABLE", "리스트를 불러오거나 저장하지 못했어요. 다시 시도해 주세요.");
    }
  }

  return {
    async overview(viewerId: string | null, view: "directory" | "preview" = "directory"): Promise<DiscoveryOverview> {
      try {
        return await query("read", async client => {
          const viewer = await readViewerProgress(client, viewerId);
          // 회원의 미리보기는 전체 후보의 관람 기록을 비교해야 추천 순위가 유지된다.
          const limit = view === "preview" && !viewerId ? LIST_PREVIEW_SIZE : MEMBER_PREVIEW_COUNT;
          const members = await readMemberPreviews(client, viewerId, limit);
          return discoveryOverview(curatedPreviews, members, viewer);
        });
      } catch (error) {
        if (viewerId || !(error instanceof ApiError) || error.status !== 503) throw error;
        // DB 설정 전에도 비회원은 무비모 선정작을 볼 수 있다.
        return { ...discoveryOverview(curatedPreviews, [], GUEST), membersUnavailable: true };
      }
    },

    async detail(viewerId: string | null, listId: string) {
      const list = curated.get(listId);
      if (!list) requireMemberListId(listId);
      if (list && !viewerId) return discoveryDetail(list, GUEST);
      return query("read", async client => {
        const source = list ?? await readMemberList(client, viewerId, listId);
        const viewer = await readViewerProgress(client, viewerId, source);
        return discoveryDetail(source, viewer);
      });
    },

    async setSaved(userId: string, listId: string, saved: boolean) {
      const isCurated = curated.has(listId);
      if (!isCurated) requireMemberListId(listId);
      await query("write", client => updateBookmark(client, userId, listId, isCurated, saved));
    },

    async exposure(userId: string, listId: string) {
      requireMemberListId(listId);
      return query("read", async client => {
        const { rows: [list] } = await client.query<{ listed: boolean }>(
          `SELECT pub.list_id IS NOT NULL AS listed FROM moviemo.film_lists l
             LEFT JOIN moviemo.list_publications pub ON pub.list_id = l.id
             WHERE l.id = $1 AND l.owner_id = $2`,
          [listId, userId],
        );
        if (!list) throw missingList();
        return list.listed;
      });
    },

    async setExposure(userId: string, listId: string, listed: boolean, revision: number) {
      requireMemberListId(listId);
      await query("write", client => updatePublication(client, userId, listId, listed, revision));
    },
  };
}
