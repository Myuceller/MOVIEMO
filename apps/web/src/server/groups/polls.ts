import "server-only";
import { randomInt, randomUUID } from "node:crypto";
import { findLeadingCandidates, findPollWinner } from "@/lib/group-poll";
import type { DatabaseClient } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";
import type { GroupAction, GroupPoll, GroupPollCandidate } from "@/types/group";

export type GroupPollAction = Extract<GroupAction, {
  action:
    | "createPoll"
    | "addPollCandidate"
    | "removePollCandidate"
    | "savePollVotes"
    | "closePoll"
    | "decidePoll"
    | "markPollWatched"
    | "deletePoll";
}>;

/** A poll as stored, with every vote visible. */
type StoredPoll = Omit<GroupPoll, "candidates" | "voterCount"> & {
  candidates: (Omit<GroupPollCandidate, "voterIds" | "isMyVote"> & { voterIds: string[] })[];
};

type PollRow = Omit<StoredPoll, "candidates" | "closesAt" | "watchedAt"> & {
  closesAt: Date | null;
  watchedAt: Date | null;
};

type CandidateRow = StoredPoll["candidates"][number] & { pollId: string };

function pollNotFound() {
  return new ApiError(404, "POLL_NOT_FOUND", "투표를 찾을 수 없어요.");
}

function candidateNotFound() {
  return new ApiError(404, "CANDIDATE_NOT_FOUND", "투표할 영화를 찾을 수 없어요.");
}

async function loadPolls(
  client: DatabaseClient,
  groupId: string,
  userId: string,
  pollId: string | null = null,
): Promise<StoredPoll[]> {
  // The group owner steps in when the creator is no longer a member.
  const polls = await client.query<PollRow>(
    `SELECT p.id, p.title, p.allows_multiple AS "allowsMultiple", p.closes_at AS "closesAt",
      (p.closes_at IS NOT NULL AND p.closes_at <= now()) AS "isClosed",
      p.watched_at AS "watchedAt", p.decided_candidate_id AS "decidedCandidateId",
      (COALESCE(p.creator_id = $2, false) OR (g.owner_id = $2 AND NOT EXISTS (
        SELECT 1 FROM scenelog.group_members m
        WHERE m.group_id = p.group_id AND m.user_id = p.creator_id AND m.status = 'member'
      ))) AS "canManage"
    FROM scenelog.group_polls p JOIN scenelog.friend_groups g ON g.id = p.group_id
    WHERE p.group_id = $1 AND ($3::uuid IS NULL OR p.id = $3::uuid)
    ORDER BY p.created_at, p.id`,
    [groupId, userId, pollId],
  );
  const candidates = await client.query<CandidateRow>(
    `SELECT c.id, c.poll_id AS "pollId", c.movie, c.added_by AS "addedById",
      author.display_name AS "addedByName",
      ARRAY(SELECT v.user_id FROM scenelog.group_poll_votes v
        WHERE v.candidate_id = c.id ORDER BY v.created_at, v.user_id) AS "voterIds"
    FROM scenelog.group_poll_candidates c
    LEFT JOIN scenelog.profiles author ON author.user_id = c.added_by
    WHERE c.group_id = $1 AND ($2::uuid IS NULL OR c.poll_id = $2::uuid)
    ORDER BY c.created_at, c.id`,
    [groupId, pollId],
  );
  return polls.rows.map((poll) => ({
    ...poll,
    closesAt: poll.closesAt?.toISOString() ?? null,
    watchedAt: poll.watchedAt?.toISOString() ?? null,
    candidates: candidates.rows
      .filter((candidate) => candidate.pollId === poll.id)
      .map(({ id, movie, addedById, addedByName, voterIds }) =>
        ({ id, movie, addedById, addedByName, voterIds })),
  }));
}

function hideResultsUntilVoted(poll: StoredPoll, userId: string): GroupPoll {
  const voterIds = new Set(poll.candidates.flatMap((candidate) => candidate.voterIds));
  const canSeeResults = poll.isClosed || voterIds.has(userId);
  return {
    ...poll,
    voterCount: voterIds.size,
    candidates: poll.candidates.map((candidate) => ({
      ...candidate,
      isMyVote: candidate.voterIds.includes(userId),
      voterIds: canSeeResults ? candidate.voterIds : null,
    })),
  };
}

export async function readGroupPolls(client: DatabaseClient, groupId: string, userId: string) {
  const polls = await loadPolls(client, groupId, userId);
  return polls.map((poll) => hideResultsUntilVoted(poll, userId));
}

async function requirePoll(
  client: DatabaseClient,
  groupId: string,
  userId: string,
  pollId: string,
) {
  const [poll] = await loadPolls(client, groupId, userId, pollId);
  if (!poll) throw pollNotFound();
  return poll;
}

function requireOpenPoll(poll: StoredPoll) {
  if (poll.isClosed) {
    throw new ApiError(409, "POLL_CLOSED", "이미 마감한 투표예요.");
  }
}

function requirePollManager(poll: StoredPoll) {
  if (!poll.canManage) {
    throw new ApiError(403, "NOT_POLL_MANAGER", "투표를 만든 사람만 할 수 있어요.");
  }
}

async function createPoll(
  client: DatabaseClient,
  userId: string,
  action: Extract<GroupPollAction, { action: "createPoll" }>,
) {
  if (action.closesAt && Date.parse(action.closesAt) <= Date.now()) {
    throw new ApiError(400, "INVALID_DEADLINE", "마감은 지금보다 뒤로 정해 주세요.");
  }
  const pollId = randomUUID();
  await client.query(
    `INSERT INTO scenelog.group_polls(id, group_id, creator_id, title, allows_multiple, closes_at)
    VALUES ($1, $2, $3, $4, $5, $6)`,
    [pollId, action.groupId, userId, action.title, action.allowsMultiple, action.closesAt],
  );
  return { id: pollId };
}

async function addCandidate(
  client: DatabaseClient,
  userId: string,
  action: Extract<GroupPollAction, { action: "addPollCandidate" }>,
) {
  const inserted = await client.query(
    `INSERT INTO scenelog.group_poll_candidates(id, group_id, poll_id, added_by, movie)
    VALUES ($1, $2, $3, $4, $5::jsonb) ON CONFLICT DO NOTHING RETURNING id`,
    [randomUUID(), action.groupId, action.pollId, userId, JSON.stringify(action.movie)],
  );
  if (!inserted.rows.length) {
    throw new ApiError(409, "ALREADY_CANDIDATE", "이미 후보에 있는 영화예요.");
  }
}

async function replaceVotes(
  client: DatabaseClient,
  userId: string,
  poll: StoredPoll,
  action: Extract<GroupPollAction, { action: "savePollVotes" }>,
) {
  if (!poll.allowsMultiple && action.candidateIds.length > 1) {
    throw new ApiError(400, "SINGLE_CHOICE_POLL", "한 편만 고를 수 있는 투표예요.");
  }
  const pollCandidateIds = new Set(poll.candidates.map((candidate) => candidate.id));
  if (!action.candidateIds.every((candidateId) => pollCandidateIds.has(candidateId))) {
    throw candidateNotFound();
  }
  await client.query(
    "DELETE FROM scenelog.group_poll_votes WHERE poll_id = $1 AND user_id = $2",
    [poll.id, userId],
  );
  for (const candidateId of action.candidateIds) {
    await client.query(
      `INSERT INTO scenelog.group_poll_votes(group_id, poll_id, candidate_id, user_id)
      VALUES ($1, $2, $3, $4)`,
      [action.groupId, poll.id, candidateId, userId],
    );
  }
}

async function decideFilm(client: DatabaseClient, poll: StoredPoll, candidateId: string | null) {
  if (!poll.isClosed || poll.watchedAt) {
    throw new ApiError(409, "POLL_NOT_DECIDABLE", "마감한 투표만 정할 수 있어요.");
  }
  const leaders = findLeadingCandidates(poll.candidates);
  let chosen = leaders.find((candidate) => candidate.id === candidateId);
  if (candidateId === null) {
    // Drawing again should be able to change the film that is already chosen.
    const others = leaders.filter((candidate) => candidate.id !== poll.decidedCandidateId);
    const pool = others.length ? others : leaders;
    chosen = pool.length ? pool[randomInt(pool.length)] : undefined;
  }
  if (!chosen) throw candidateNotFound();
  await client.query(
    "UPDATE scenelog.group_polls SET decided_candidate_id = $2 WHERE id = $1",
    [poll.id, chosen.id],
  );
}

async function markWatched(
  client: DatabaseClient,
  groupId: string,
  userId: string,
  poll: StoredPoll,
) {
  if (poll.watchedAt) return;
  const winner = findPollWinner(poll);
  if (!winner) {
    throw new ApiError(409, "POLL_NOT_DECIDED", "볼 영화를 먼저 정해 주세요.");
  }
  await client.query(
    "UPDATE scenelog.group_polls SET watched_at = now(), decided_candidate_id = $2 WHERE id = $1",
    [poll.id, winner.id],
  );
  // A new record starts with every member; anyone in the group can correct it afterwards.
  await client.query(
    `WITH added AS (
      INSERT INTO scenelog.group_shares(id, group_id, author_id, movie, movie_category)
      SELECT $1, $2, $3, $4::jsonb, 'watched'
      WHERE NOT EXISTS (
        SELECT 1 FROM scenelog.group_shares
        WHERE group_id = $2 AND movie_category = 'watched' AND movie->>'id' = $4::jsonb->>'id'
      )
      RETURNING id
    )
    INSERT INTO scenelog.group_share_watchers(share_id, user_id)
    SELECT added.id, m.user_id FROM added
    JOIN scenelog.group_members m ON m.group_id = $2 AND m.status = 'member'`,
    [randomUUID(), groupId, userId, JSON.stringify(winner.movie)],
  );
}

/** The caller has already checked that `userId` is a member of the group. */
export async function applyGroupPollAction(
  client: DatabaseClient,
  userId: string,
  action: GroupPollAction,
): Promise<{ id: string } | { ok: true }> {
  // One change at a time per group, so a vote cannot land on a poll that is just closing.
  await client.query("SELECT id FROM scenelog.friend_groups WHERE id = $1 FOR UPDATE", [
    action.groupId,
  ]);
  if (action.action === "createPoll") {
    return createPoll(client, userId, action);
  }

  const poll = await requirePoll(client, action.groupId, userId, action.pollId);
  switch (action.action) {
    case "addPollCandidate":
      requireOpenPoll(poll);
      await addCandidate(client, userId, action);
      break;
    case "removePollCandidate": {
      requireOpenPoll(poll);
      const removed = await client.query(
        `DELETE FROM scenelog.group_poll_candidates
        WHERE id = $1 AND poll_id = $2 AND added_by = $3 RETURNING id`,
        [action.candidateId, poll.id, userId],
      );
      if (!removed.rows.length) throw candidateNotFound();
      break;
    }
    case "savePollVotes":
      requireOpenPoll(poll);
      await replaceVotes(client, userId, poll, action);
      break;
    case "closePoll":
      requirePollManager(poll);
      requireOpenPoll(poll);
      await client.query("UPDATE scenelog.group_polls SET closes_at = now() WHERE id = $1", [
        poll.id,
      ]);
      break;
    case "decidePoll":
      requirePollManager(poll);
      await decideFilm(client, poll, action.candidateId);
      break;
    case "markPollWatched":
      await markWatched(client, action.groupId, userId, poll);
      break;
    case "deletePoll":
      requirePollManager(poll);
      await client.query("DELETE FROM scenelog.group_polls WHERE id = $1", [poll.id]);
      break;
  }
  return { ok: true };
}
