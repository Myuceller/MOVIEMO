import 'server-only';
import type { DatabaseClient } from '@/server/db/pool';
import { ApiError } from '@/server/http/errors';
import type { GroupMovieCategory } from '@/types/group-movie';

// Serialize votes and category changes for the group so votes cannot target an old candidate.
async function lockGroup(client: DatabaseClient, groupId: string) {
  await client.query('SELECT id FROM scenelog.friend_groups WHERE id=$1 FOR UPDATE', [groupId]);
}

export async function saveGroupMovieVote(
  client: DatabaseClient, groupId: string, userId: string, shareId: string | null,
) {
  await lockGroup(client, groupId);
  if (shareId === null) {
    await client.query('DELETE FROM scenelog.group_movie_votes WHERE group_id=$1 AND user_id=$2', [groupId, userId]);
    return;
  }
  const candidate = await client.query(
    "SELECT id FROM scenelog.group_shares WHERE group_id=$1 AND id=$2 AND movie_category='watchlist'",
    [groupId, shareId],
  );
  if (!candidate.rows.length) throw new ApiError(404, 'CANDIDATE_NOT_FOUND', '투표할 영화를 찾을 수 없어요.');
  await client.query(`INSERT INTO scenelog.group_movie_votes(group_id,user_id,share_id) VALUES($1,$2,$3)
    ON CONFLICT (group_id,user_id) DO UPDATE SET share_id=EXCLUDED.share_id, created_at=now()`, [groupId, userId, shareId]);
}

export async function changeGroupMovieCategory(
  client: DatabaseClient, groupId: string, shareId: string, category: GroupMovieCategory,
) {
  await lockGroup(client, groupId);
  const updatedMovie = await client.query(
    'UPDATE scenelog.group_shares SET movie_category=$3 WHERE group_id=$1 AND id=$2 AND movie IS NOT NULL RETURNING id',
    [groupId, shareId, category],
  );
  if (!updatedMovie.rows.length) throw new ApiError(404, 'MOVIE_NOT_FOUND', '공유된 영화를 찾을 수 없어요.');
  if (category !== 'watchlist') {
    await client.query('DELETE FROM scenelog.group_movie_votes WHERE group_id=$1 AND share_id=$2', [groupId, shareId]);
  }
}
