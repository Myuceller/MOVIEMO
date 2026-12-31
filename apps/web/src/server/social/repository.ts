import { isNicknameConflict } from "./nickname-availability";
import "server-only";
import { filterSharedRecord } from "@/server/moderation/content-filter";
import { findAchievement } from "@/lib/achievements";
import type { User } from "@supabase/supabase-js";
import { initialProfileName } from "@/lib/profile-name";
import type { UserSearchResult } from "@/types/search";
import { getDatabasePool, type DatabaseClient } from "@/server/db/pool";
import { cancelGroupInvitationsBetween, INVITATION_FRIENDSHIP } from "@/server/groups/invitations";
import { ApiError } from "@/server/http/errors";
import type { ServerTiming } from "@/server/http/server-timing";
import type {
  FriendshipAction, FriendshipState, OwnProfile, SocialCollection,
  SocialList, SocialProfile, SocialRecord, SocialSummary, SocialTab,
} from "@moviemo/types";
import { avatarUrl } from "@/server/supabase/storage";
import { inTransaction } from "@/server/db/transaction";
import { readSavedAvatars, takeSavedAvatar } from "./avatar-ownership";
import { lockMemberPair } from "./blocks";
import {
  CAN_VIEW_COLLECTION_SQL, CAN_VIEW_RATINGS_SQL, CAN_VIEW_REVIEWS_SQL, sharedRecordFieldsSql,
} from "./collection-visibility";
import { readTasteSummary } from "./taste-summary";

type WithAvatarPath<T> = Omit<T, "avatarUrl"> & { avatarPath: string | null };
function withAvatar<T extends { avatarPath: string | null; equippedTitle: string }>(row: T) {
  const { avatarPath, ...rest } = row;
  return { ...rest, equippedTitle: findAchievement(row.equippedTitle).id, avatarUrl: avatarUrl(avatarPath) };
}

export type SocialActor = string | Pick<User, "id" | "user_metadata">;
function actorId(actor: SocialActor) { return typeof actor === "string" ? actor : actor.id; }
function actorName(actor: SocialActor) { return initialProfileName(actorId(actor), typeof actor === "string" ? undefined : actor.user_metadata?.display_name); }

const PAGE_SIZE = 10;
const OWN_PROFILE = `user_id AS id, display_name AS "displayName", collection_visibility AS "collectionVisibility",
  share_ratings AS "shareRatings", share_reviews AS "shareReviews",
  avatar_path AS "avatarPath", equipped_title AS "equippedTitle"`;
const SEARCH_PROFILE = `p.user_id AS id, p.display_name AS "displayName", p.avatar_path AS "avatarPath", p.equipped_title AS "equippedTitle",
  ${CAN_VIEW_COLLECTION_SQL} AS "canViewCollection",
  CASE WHEN ${CAN_VIEW_COLLECTION_SQL} AND ${CAN_VIEW_RATINGS_SQL} THEN
    (SELECT count(*)::int FROM (SELECT DISTINCT ON (movie_id) rating_tenths FROM moviemo.viewing_logs
      WHERE user_id = p.user_id ORDER BY movie_id, created_at DESC, position DESC) latest WHERE rating_tenths IS NOT NULL)
    ELSE NULL END AS "ratedCount",
  CASE WHEN ${CAN_VIEW_COLLECTION_SQL} AND ${CAN_VIEW_REVIEWS_SQL} THEN
    (SELECT count(*)::int FROM moviemo.viewing_logs WHERE user_id = p.user_id AND btrim(review) <> '')
    ELSE NULL END AS "reviewCount"`;
const PROFILE = `${SEARCH_PROFILE}, p.collection_visibility AS "collectionVisibility",
  COALESCE((SELECT CASE WHEN f.status = 'accepted' THEN 'friends'
    WHEN f.requester_id = $1 THEN 'outgoing' ELSE 'incoming' END FROM moviemo.friendships f
    WHERE (f.requester_id = $1 AND f.recipient_id = p.user_id)
       OR (f.recipient_id = $1 AND f.requester_id = p.user_id)), 'none') AS friendship,
  (SELECT count(*)::int FROM moviemo.friendships WHERE status = 'accepted'
    AND (requester_id = p.user_id OR recipient_id = p.user_id)) AS "friendCount"`;
const RECORD = `l.id, l.user_id AS "userId", p.display_name AS "displayName", p.avatar_path AS "avatarPath", p.equipped_title AS "equippedTitle", m.metadata AS movie,
  ${sharedRecordFieldsSql("social")},
  to_char(l.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;

async function withSocial<T>(actor: SocialActor, work: (client: DatabaseClient) => Promise<T>, timing?: ServerTiming): Promise<T> {
  const uid = actorId(actor);
  try {
    const connect = () => getDatabasePool().connect();
    const client = await (timing ? timing.measure("db_connect", connect) : connect());
    try {
      const prepare = () => client.query(`INSERT INTO moviemo.profiles (user_id, display_name) VALUES ($1, $2)
        ON CONFLICT (user_id) DO NOTHING`, [uid, actorName(actor)]);
      await (timing ? timing.measure("db_prepare", prepare) : prepare());
      return await work(client);
    } finally { client.release(); }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, "SOCIAL_UNAVAILABLE", "친구 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export function readSocialProfile(actor: SocialActor, target = actorId(actor), page = 1): Promise<SocialCollection> {
  const uid = actorId(actor);
  return withSocial(actor, async client => {
    const { rows: [profile] } = await client.query<WithAvatarPath<SocialProfile>>(
      `SELECT profile.*,
         CASE WHEN profile.friendship = 'friends' THEN ARRAY(
           SELECT g.name FROM moviemo.friend_groups g
           JOIN moviemo.group_members viewer ON viewer.group_id = g.id
           JOIN moviemo.group_members friend ON friend.group_id = g.id
           WHERE viewer.user_id = $1 AND viewer.status = 'member'
             AND friend.user_id = $2 AND friend.status = 'member'
           ORDER BY g.name
         ) ELSE ARRAY[]::text[] END AS "commonGroupNames"
       FROM (SELECT ${PROFILE} FROM moviemo.profiles p
             WHERE p.user_id = $2 AND NOT moviemo.members_blocked($1, p.user_id)) profile`,
      [uid, target],
    );
    if (!profile) throw new ApiError(404, "PROFILE_NOT_FOUND", "사용자를 찾을 수 없습니다.");
    // Repeat the visibility check in the records query, including after a privacy change.
    const { rows } = await client.query<WithAvatarPath<SocialRecord>>(`SELECT ${RECORD} FROM (
      SELECT DISTINCT ON (movie_id) * FROM moviemo.viewing_logs WHERE user_id = $2
      ORDER BY movie_id, created_at DESC, position DESC
    ) l JOIN moviemo.profiles p ON p.user_id = l.user_id
      JOIN moviemo.archive_movies m ON m.user_id = l.user_id AND m.movie_id = l.movie_id
      WHERE ${CAN_VIEW_COLLECTION_SQL} AND NOT moviemo.members_blocked($1, p.user_id)
      ORDER BY l.created_at DESC, l.id DESC LIMIT $3 OFFSET $4`, [uid, target, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE]);
    const taste = profile.canViewCollection ? await readTasteSummary(client, uid, target) : null;
    return { profile: withAvatar(profile), records: rows.slice(0, PAGE_SIZE).map(numericRating), taste, page, hasNext: rows.length > PAGE_SIZE };
  });
}

function numericRating(record: WithAvatarPath<SocialRecord>): SocialRecord {
  return filterSharedRecord({ ...withAvatar(record), rating: record.rating === null ? null : Number(record.rating) });
}

// 비회원은 프로필을 생성하지 않고 /people/[id]로 열 수 있는 공개 계정만 찾는다.
export async function searchPublicProfiles(query: string, page: number) {
  if (!query.trim()) return { users: [], hasNext: false };
  const client = await getDatabasePool().connect();
  try {
    const { rows } = await client.query<WithAvatarPath<UserSearchResult>>(`
      SELECT ${SEARCH_PROFILE} FROM moviemo.profiles p
      WHERE p.collection_visibility = 'public'
        AND strpos(lower(p.display_name), lower($2)) > 0
        AND NOT moviemo.members_blocked($1, p.user_id)
      ORDER BY p.display_name, p.user_id LIMIT $3 OFFSET $4`,
      [null, query, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE],
    );
    return { users: rows.slice(0, PAGE_SIZE).map(withAvatar), hasNext: rows.length > PAGE_SIZE };
  } finally {
    client.release();
  }
}

export function listSocial(actor: SocialActor, tab: SocialTab, query: string, page: number): Promise<SocialList> {
  const uid = actorId(actor);
  return withSocial(actor, async client => {
    if (tab === "feed") {
      const { rows } = await client.query<WithAvatarPath<SocialRecord>>(`SELECT ${RECORD}
        FROM moviemo.viewing_logs l JOIN moviemo.profiles p ON p.user_id = l.user_id
        JOIN moviemo.friendships f ON f.status = 'accepted' AND
          ((f.requester_id = $1 AND f.recipient_id = l.user_id) OR (f.recipient_id = $1 AND f.requester_id = l.user_id))
        JOIN moviemo.archive_movies m ON m.user_id = l.user_id AND m.movie_id = l.movie_id
        WHERE ${CAN_VIEW_COLLECTION_SQL} AND NOT moviemo.members_blocked($1, p.user_id)
        ORDER BY l.created_at DESC, l.user_id, l.id DESC LIMIT $2 OFFSET $3`,
      [uid, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE]);
      return { users: [], records: rows.slice(0, PAGE_SIZE).map(numericRating), page, hasNext: rows.length > PAGE_SIZE };
    }
    const condition = tab === "friends" ? `EXISTS (SELECT 1 FROM moviemo.friendships WHERE status = 'accepted' AND
      ((requester_id = $1 AND recipient_id = p.user_id) OR (recipient_id = $1 AND requester_id = p.user_id)))`
      : tab === "incoming" ? "EXISTS (SELECT 1 FROM moviemo.friendships WHERE recipient_id = $1 AND requester_id = p.user_id AND status = 'pending')"
      : tab === "outgoing" ? "EXISTS (SELECT 1 FROM moviemo.friendships WHERE requester_id = $1 AND recipient_id = p.user_id AND status = 'pending')" : "TRUE";
    if (tab === "discover" && !query.trim()) return { users: [], records: [], page, hasNext: false };
    const { rows } = await client.query<WithAvatarPath<SocialProfile>>(`SELECT ${PROFILE} FROM moviemo.profiles p
      WHERE p.user_id <> $1 AND ${condition} AND strpos(lower(p.display_name), lower($2)) > 0
        AND NOT moviemo.members_blocked($1, p.user_id)
      ORDER BY p.display_name, p.user_id LIMIT $3 OFFSET $4`, [uid, query, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE]);
    return { users: rows.slice(0, PAGE_SIZE).map(withAvatar), records: [], page, hasNext: rows.length > PAGE_SIZE };
  });
}

type SharingSettings = Required<Pick<OwnProfile, "collectionVisibility" | "shareRatings" | "shareReviews">>;
interface ProfileChanges extends Partial<SharingSettings> {
  displayName?: string;
  expectedSharing?: SharingSettings;
}

export function saveSocialProfile(actor: SocialActor, changes: ProfileChanges) {
  const userId = actorId(actor);
  const { displayName, collectionVisibility, shareRatings, shareReviews, expectedSharing } = changes;
  return withSocial(actor, async client => {
    try {
      // 확인한 대상과 공개 항목을 같은 UPDATE에서 비교해 서로 다른 기기의 공개 요청이 합쳐지지 않게 한다.
      const { rows: [profile] } = await client.query<WithAvatarPath<OwnProfile>>(
        `UPDATE moviemo.profiles
         SET display_name = COALESCE($2, display_name),
             collection_visibility = COALESCE($3, collection_visibility),
             collection_public = COALESCE($3 = 'public', collection_public),
             share_ratings = COALESCE($4, share_ratings),
             share_reviews = COALESCE($5, share_reviews),
             updated_at = now()
         WHERE user_id = $1
           AND ($6::text IS NULL OR (
             collection_visibility = $6 AND share_ratings = $7 AND share_reviews = $8
           ))
         RETURNING ${OWN_PROFILE}`,
        [
          userId, displayName ?? null, collectionVisibility ?? null, shareRatings ?? null, shareReviews ?? null,
          expectedSharing?.collectionVisibility ?? null, expectedSharing?.shareRatings ?? null,
          expectedSharing?.shareReviews ?? null,
        ],
      );
      if (!profile) {
        throw new ApiError(409, "SHARING_CHANGED", "다른 기기에서 공개 설정이 바뀌었어요. 다시 불러온 뒤 확인해 주세요.");
      }
      return withAvatar(profile);
    } catch (error) {
      if (isNicknameConflict(error)) {
        throw new ApiError(409, "NICKNAME_TAKEN", "이미 사용 중인 닉네임이에요.");
      }
      throw error;
    }
  });
}

export function readOwnProfile(actor: SocialActor, timing?: ServerTiming): Promise<OwnProfile> {
  const uid = actorId(actor);
  return withSocial(actor, async client => {
    const query = () => client.query<WithAvatarPath<OwnProfile>>(
      `SELECT ${OWN_PROFILE} FROM moviemo.profiles WHERE user_id = $1`, [uid],
    );
    const { rows: [profile] } = await (timing ? timing.measure("db_query", query) : query());
    const own = withAvatar(profile);
    const savedAvatars = await readSavedAvatars(client, uid);
    return savedAvatars.length ? { ...own, savedAvatars } : own;
  }, timing);
}

export async function replaceAvatar(actor: SocialActor, selection: string | null | { sourceId: string }): Promise<{ previousPath: string | null; profile: OwnProfile }> {
  const uid = actorId(actor);
  try {
    return await inTransaction(getDatabasePool(), async client => {
      await client.query(`INSERT INTO moviemo.profiles (user_id, display_name) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [uid, actorName(actor)]);
      const { rows: [previous] } = await client.query<{ avatar_path: string | null }>("SELECT avatar_path FROM moviemo.profiles WHERE user_id = $1 FOR UPDATE", [uid]);
      const path = selection && typeof selection === "object"
        ? await takeSavedAvatar(client, uid, selection.sourceId)
        : selection;
      const { rows: [profile] } = await client.query<WithAvatarPath<OwnProfile>>(`UPDATE moviemo.profiles SET avatar_path = $2, updated_at = now() WHERE user_id = $1
        RETURNING ${OWN_PROFILE}`, [uid, path]);
      return { previousPath: previous.avatar_path, profile: withAvatar(profile) };
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, "PROFILE_SAVE_FAILED", "프로필 사진을 저장하지 못했습니다. 다시 시도해 주세요.");
  }
}

export async function saveFriendship(actor: SocialActor, target: string, action: FriendshipAction): Promise<{ userId: string; friendship: FriendshipState }> {
  const uid = actorId(actor);
  if (uid === target) throw new ApiError(400, "SELF_FRIEND_REQUEST", "자신에게 친구 요청을 보낼 수 없습니다.");
  try {
    return await inTransaction(getDatabasePool(), async client => {
      await client.query(`INSERT INTO moviemo.profiles (user_id, display_name) VALUES ($1, $2)
        ON CONFLICT DO NOTHING`, [uid, actorName(actor)]);
      await lockMemberPair(client, uid, target);
      // 잠금을 기다리는 동안 확정된 차단도 새 쿼리에서 확인한다.
      const { rows: [pairState] } = await client.query<{ blocked: boolean }>(
        "SELECT moviemo.members_blocked($1, $2) AS blocked", [uid, target],
      );
      if (pairState.blocked) throw new ApiError(404, "PROFILE_NOT_FOUND", "사용자를 찾을 수 없습니다.");
      const pair = "(requester_id = $1 AND recipient_id = $2) OR (requester_id = $2 AND recipient_id = $1)";
      const { rows: [existing] } = await client.query<{ requester_id: string; recipient_id: string; status: "pending" | "accepted" }>(
        `SELECT requester_id, recipient_id, status FROM moviemo.friendships WHERE ${pair} FOR UPDATE`, [uid, target],
      );
      const conflict = () => new ApiError(409, "FRIENDSHIP_CHANGED", "친구 요청 상태가 바뀌었어요. 다시 확인해 주세요.");
      let friendship: FriendshipState = "none";
      if (action === "request") {
        if (existing?.status === "accepted") friendship = "friends";
        else if (existing && existing.requester_id !== uid) throw conflict();
        else {
          if (!existing) await client.query("INSERT INTO moviemo.friendships (requester_id, recipient_id) VALUES ($1, $2)", [uid, target]);
          friendship = "outgoing";
        }
      } else if (action === "accept") {
        if (!existing || existing.recipient_id !== uid) throw conflict();
        if (existing.status === "pending") await client.query(`UPDATE moviemo.friendships SET status = 'accepted', updated_at = now() WHERE ${pair}`, [uid, target]);
        friendship = "friends";
      } else if (existing) {
        const allowed = action === "remove" ? existing.status === "accepted"
          : existing.status === "pending" && (action === "cancel" ? existing.requester_id === uid : existing.recipient_id === uid);
        if (!allowed) throw conflict();
        if (action === "remove") {
          await cancelGroupInvitationsBetween(client, uid, target);
        }
        await client.query(`DELETE FROM moviemo.friendships WHERE ${pair}`, [uid, target]);
      }
      return { userId: target, friendship };
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, "FRIENDSHIP_UNAVAILABLE", "친구 요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}

export function readSocialSummary(actor: SocialActor): Promise<SocialSummary> {
  return withSocial(actor, async client => {
    const { rows: [summary] } = await client.query<SocialSummary>(`SELECT
      (SELECT count(*)::int FROM moviemo.friendships
       WHERE recipient_id = $1 AND status = 'pending'
         AND NOT moviemo.members_blocked($1, requester_id)) AS "incomingRequests",
      (SELECT count(*)::int FROM moviemo.group_members invitation
       WHERE invitation.user_id = $1 AND invitation.status = 'invited'
         AND EXISTS (${INVITATION_FRIENDSHIP})) AS "incomingGroupInvitations"`, [actorId(actor)]);
    return summary;
  });
}
