import "server-only";
import { getDatabasePool, type DatabasePool } from "@/server/db/pool";
import { filmListContentSchema, filmListIdSchema } from "@/server/film-lists/schema";
import { requireShareableText } from "@/server/moderation/content-filter";
import { tierListContentSchema, tierListIdSchema } from "@/server/tier-lists/schema";

const PREVIEW_TIMEOUT_MS = 1_500;
const previewSources = {
  lists: {
    table: "moviemo.film_lists",
    idSchema: filmListIdSchema,
    titleSchema: filmListContentSchema.shape.title,
  },
  "tier-lists": {
    table: "moviemo.tier_lists",
    idSchema: tierListIdSchema,
    titleSchema: tierListContentSchema.shape.title,
  },
} as const;
type ListKind = keyof typeof previewSources;

export function createPublicListTitleReader(getPool: () => DatabasePool = getDatabasePool) {
  return async function readPublicListTitle(
    kind: ListKind,
    listId: string,
    signal?: AbortSignal,
  ): Promise<string | null> {
    if (!Object.hasOwn(previewSources, kind) || signal?.aborted) {
      return null;
    }
    const source = previewSources[kind];
    if (!source.idSchema.safeParse(listId).success) {
      return null;
    }

    const deadline = Promise.withResolvers<null>();
    const cancel = () => deadline.resolve(null);
    const timer = setTimeout(cancel, PREVIEW_TIMEOUT_MS);
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      const connection = getPool().connect();
      const client = await Promise.race([connection, deadline.promise]);
      if (!client) {
        // 풀의 연결 대기는 취소할 수 없으므로 뒤늦게 받은 연결은 쿼리 없이 반환한다.
        void connection.then(lateClient => lateClient.release()).catch(() => null);
        return null;
      }
      if (signal?.aborted) {
        client.release();
        return null;
      }

      let hasQueryFinished = false;
      try {
        // 비회원의 일반 링크 권한으로 제목만 읽는다. 기본 티어표도 동기화하지 않는다.
        const query = client.query<{ title: string }>(
          `SELECT list.title
             FROM ${source.table} list
            WHERE list.id = $1 AND list.visibility = 'public'
              AND NOT moviemo.members_blocked(NULL::text, list.owner_id)
              AND NOT EXISTS (
                SELECT 1 FROM moviemo.pending_account_cleanups cleanup
                 WHERE cleanup.user_id::text = list.owner_id
              )`,
          [listId],
        );
        const result = await Promise.race([query, deadline.promise]);
        if (!result) {
          return null;
        }
        hasQueryFinished = true;
        const title = source.titleSchema.safeParse(result.rows[0]?.title);
        if (!title.success || signal?.aborted) {
          return null;
        }
        requireShareableText(title.data);
        return title.data;
      } finally {
        // 아직 실행 중인 쿼리가 다른 요청에서 재사용되지 않도록 연결을 폐기한다.
        client.release(!hasQueryFinished);
      }
    } catch {
      // 공개 조건을 확인하지 못해도 페이지는 일반 제목으로 열 수 있어야 한다.
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  };
}

export const getPublicListTitle = createPublicListTitleReader();
