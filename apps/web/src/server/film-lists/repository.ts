import "server-only";
import { findCreatedBoard, type CreationRequest } from "./creation";
import { randomUUID } from "node:crypto";
import { getDatabasePool, type DatabasePool, type DatabaseClient } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";
import { ApiError } from "@/server/http/errors";
import { initialProfileName } from "@/lib/profile-name";
import type { QueryResultRow } from "pg";
import {
  FILM_LIST_COVER_SIZE,
  FILM_LIST_POSTER_PAGE_SIZE,
  type FilmList,
  type FilmListContent,
  type FilmListChoice,
  type FilmListPoster,
  type FilmListSummary,
} from "@/types/film-list";
import { CAN_SHARE_LIST_WITH_GROUP_SQL } from "./visibility";

const LIST_CHOICE_COLUMNS = `l.id, l.title, jsonb_array_length(l.items) AS "itemCount"`;
const MY_LISTS = "FROM moviemo.film_lists l WHERE l.owner_id = $1";
const LIST_DISPLAY_ORDER = "ORDER BY l.updated_at DESC, l.id";

// The JSON path selects a bounded range before the projection reads any movie fields.
const POSTERS_IN_RANGE = `(
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', movie->>'id', 'title', movie->>'title', 'poster', movie->>'poster'
  ) ORDER BY position), '[]'::jsonb)
  FROM jsonb_path_query(l.items, '$[$start to $end].movie',
    jsonb_build_object('start', $2::bigint, 'end', $2::bigint + $3::integer - 1))
    WITH ORDINALITY AS selected(movie, position)
)`;
const FILM_LIST_SELECT_COLUMNS = `l.id, l.owner_id AS "ownerId", p.display_name AS "ownerName", l.title, l.description, l.visibility, l.items, l.revision, l.updated_at::text AS "updatedAt"`;
const CAN_VIEW_FILM_LIST_SQL = `NOT moviemo.members_blocked($2, l.owner_id)
  AND (l.owner_id = $2 OR l.visibility = 'public' OR (l.visibility = 'friends' AND EXISTS (
  SELECT 1 FROM moviemo.friendships f WHERE f.status = 'accepted' AND
  ((f.requester_id = $2 AND f.recipient_id = l.owner_id) OR (f.recipient_id = $2 AND f.requester_id = l.owner_id)))))`;
function throwFilmListError(error: unknown): never {
  if (error instanceof ApiError) throw error;
  throw new ApiError(
    503,
    "LIST_UNAVAILABLE",
    "리스트를 저장하거나 불러오지 못했어요. 다시 시도해 주세요.",
  );
}

export function createListRepository(getPool: () => DatabasePool = getDatabasePool) {
  async function readRows<T extends QueryResultRow>(sql: string, values: unknown[]): Promise<T[]> {
    try {
      const client = await getPool().connect();
      try {
        return (await client.query<T>(sql, values)).rows;
      } finally {
        client.release();
      }
    } catch (error) {
      throwFilmListError(error);
    }
  }

  async function runFilmListTransaction<T>(
    operation: (client: DatabaseClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await inTransaction(getPool(), operation);
    } catch (error) {
      throwFilmListError(error);
    }
  }
  async function read(client: DatabaseClient, id: string, viewerId: string | null) {
    const {
      rows: [list],
    } = await client.query<FilmList & { listed: boolean }>(
      `SELECT ${FILM_LIST_SELECT_COLUMNS},
              EXISTS (SELECT 1 FROM moviemo.list_publications WHERE list_id = l.id) AS listed
         FROM moviemo.film_lists l JOIN moviemo.profiles p ON p.user_id = l.owner_id
         WHERE l.id = $1 AND ${CAN_VIEW_FILM_LIST_SQL}`,
      [id, viewerId],
    );
    if (!list) {
      throw new ApiError(
        404,
        "LIST_NOT_FOUND",
        "리스트가 없거나 볼 수 있는 권한이 없어요. 친구 공개 리스트는 로그인 후 확인해 주세요.",
      );
    }
    return list;
  }
  return {
    mineChoices: (userId: string) => readRows<FilmListChoice>(
      `SELECT ${LIST_CHOICE_COLUMNS} ${MY_LISTS}
        AND ${CAN_SHARE_LIST_WITH_GROUP_SQL} ${LIST_DISPLAY_ORDER}`,
      [userId],
    ),
    mineSummaries: (userId: string) => readRows<FilmListSummary>(
      `SELECT ${LIST_CHOICE_COLUMNS}, l.description, l.visibility, l.revision,
        ${POSTERS_IN_RANGE} AS posters ${MY_LISTS} ${LIST_DISPLAY_ORDER}`,
      [userId, 0, FILM_LIST_COVER_SIZE],
    ),
    async readOwnerPosters(
      userId: string,
      listId: string,
      { offset, revision }: { offset: number; revision: number },
    ): Promise<{ posters: FilmListPoster[] }> {
      const [row] = await readRows<{ revision: number; posters: FilmListPoster[] }>(
        `SELECT l.revision,
          CASE WHEN l.revision = $5 AND $2::bigint < jsonb_array_length(l.items)
            THEN ${POSTERS_IN_RANGE} ELSE '[]'::jsonb END AS posters
          FROM moviemo.film_lists l WHERE l.owner_id = $1 AND l.id = $4`,
        [userId, offset, FILM_LIST_POSTER_PAGE_SIZE, listId, revision],
      );
      if (!row) throw new ApiError(404, "LIST_NOT_FOUND", "리스트를 찾을 수 없어요.");
      if (row.revision !== revision) {
        throw new ApiError(409, "LIST_CONFLICT", "리스트가 변경되었어요. 최신 리스트를 다시 불러와 주세요.");
      }
      return { posters: row.posters };
    },
    mine: (userId: string) =>
      runFilmListTransaction(
        async (client) =>
          (
            await client.query<FilmList>(
              `SELECT ${FILM_LIST_SELECT_COLUMNS} FROM moviemo.film_lists l JOIN moviemo.profiles p ON p.user_id = l.owner_id WHERE l.owner_id = $1 ORDER BY l.updated_at DESC, l.id`,
              [userId],
            )
          ).rows,
      ),
    read: (id: string, viewerId: string | null) =>
      runFilmListTransaction((client) => read(client, id, viewerId)),
    create: (userId: string, content: FilmListContent, creation?: CreationRequest) =>
      runFilmListTransaction(async (client) => {
        await client.query(
          "INSERT INTO moviemo.profiles(user_id, display_name) VALUES ($1,$2) ON CONFLICT DO NOTHING",
          [userId, initialProfileName(userId, undefined)],
        );
        const existingId = await findCreatedBoard(client, "lists", userId, creation);
        if (existingId) return read(client, existingId, userId);
        const id = randomUUID();
        await client.query(
          "INSERT INTO moviemo.film_lists(id, owner_id, title, description, visibility, items, creation_key, creation_hash) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)",
          [
            id,
            userId,
            content.title,
            content.description,
            content.visibility,
            JSON.stringify(content.items),
            creation?.key ?? null,
            creation?.hash ?? null,
          ],
        );
        return read(client, id, userId);
      }),
    update: (userId: string, id: string, content: FilmListContent, revision: number) =>
      runFilmListTransaction(async (client) => {
        const { rows: [updated] } = await client.query<{ previousVisibility: FilmList["visibility"] }>(
          `WITH current_list AS (
            SELECT id, visibility FROM moviemo.film_lists
            WHERE id = $1 AND owner_id = $2 AND revision = $7
            FOR UPDATE
          )
          UPDATE moviemo.film_lists AS l
          SET title = $3, description = $4, visibility = $5, items = $6::jsonb,
              revision = l.revision + 1, updated_at = now()
          FROM current_list
          WHERE l.id = current_list.id
          RETURNING current_list.visibility AS "previousVisibility"`,
          [
            id,
            userId,
            content.title,
            content.description,
            content.visibility,
            JSON.stringify(content.items),
            revision,
          ],
        );
        if (!updated) {
          throw new ApiError(
            409,
            "LIST_CONFLICT",
            "리스트가 변경되었거나 수정 권한이 없어요. 내 리스트에서 다시 열어 주세요.",
          );
        }
        // 예전에 비공개 상태로 공유된 리스트도 공개 범위를 넓힐 때 자동으로 다시 공유하지 않는다.
        if (content.visibility === "private" || updated.previousVisibility === "private") {
          await client.query("DELETE FROM moviemo.group_shares WHERE list_id = $1", [id]);
        }
        return read(client, id, userId);
      }),
    remove: (userId: string, id: string, revision: number) =>
      runFilmListTransaction(async (client) => {
        const { rows } = await client.query(
          "DELETE FROM moviemo.film_lists WHERE id=$1 AND owner_id=$2 AND revision=$3 RETURNING id",
          [id, userId, revision],
        );
        if (!rows.length) {
          throw new ApiError(
            409,
            "LIST_CONFLICT",
            "리스트가 변경되었거나 삭제 권한이 없어요. 내 리스트에서 다시 열어 주세요.",
          );
        }
      }),
  };
}
