import "server-only";
import { randomInt, randomUUID } from "node:crypto";
import { findLeadingCandidates, findPollWinner } from "@/lib/group-poll";
import type { DatabaseClient } from "@/server/db/pool";
import { ApiError } from "@/server/http/errors";
import type { GroupAction, GroupPoll, GroupPollCandidate } from "@/types/group";
import { saveShareWatchers } from "./watchers";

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

type PollRow = Omit<GroupPoll, "candidates" | "closesAt" | "watchedAt"> & {
  closesAt: Date | null;
  watchedAt: Date | null;
};

type CandidateRow = GroupPollCandidate & { pollId: string };

function pollNotFound() {
  return new ApiError(404, "POLL_NOT_FOUND", "투표를 찾을 수 없어요.");
}

function candidateNotFound() {
  return new ApiError(404, "CANDIDATE_NOT_FOUND", "투표할 영화를 찾을 수 없어요.");
}

export async function readGroupPolls(
  client: DatabaseClient,
  groupId: string,
  userId: string,
  pollId: string | null = null,
): Promise<GroupPoll[]> {
  // The group owner steps in when the creator is no longer a member.
  const polls = await client.query<PollRow>(
    `SELECT p.id, p.title, p.allows_multiple AS "allowsMultiple", p.is_anonymous AS "isAnonymous",
      p.closes_at AS "closesAt",
      (p.closes_at IS NOT NULL AND p.closes_at <= now()) AS "isClosed",
      p.watched_at AS "watchedAt", p.decided_candidate_id AS "decidedCandidateId",
      (SELECT count(DISTINCT ballot.user_id)::int FROM moviemo.group_poll_ballots ballot
        WHERE ballot.poll_id = p.id) AS "voterCount",
      (COALESCE(p.creator_id = $2, false) OR (g.owner_id = $2 AND NOT EXISTS (
        SELECT 1 FROM moviemo.group_members m
        WHERE m.group_id = p.group_id AND m.user_id = p.creator_id AND m.status = 'member'
      ))) AS "canManage"
    FROM moviemo.group_polls p JOIN moviemo.friend_groups g ON g.id = p.group_id
    WHERE p.group_id = $1 AND ($3::uuid IS NULL OR p.id = $3::uuid)
      AND NOT moviemo.members_blocked($2, p.creator_id)
    ORDER BY p.created_at, p.id`,
    [groupId, userId, pollId],
  );
  // 익명 투표는 마감 후에도 투표자 ID를 DB 밖으로 가져오지 않는다.
  const candidates = await client.query<CandidateRow>(
    `SELECT c.id, c.poll_id AS "pollId", c.movie, c.added_by AS "addedById",
      author.display_name AS "addedByName",
      counts."voteCount", counts."isMyVote", counts."voterIds"
    FROM moviemo.group_poll_candidates c
    JOIN moviemo.group_polls p ON p.id = c.poll_id
    LEFT JOIN moviemo.profiles author ON author.user_id = c.added_by
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS "voteCount",
        COALESCE(bool_or(ballot.user_id = $3), false) AS "isMyVote",
        array_agg(ballot.user_id ORDER BY ballot.created_at, ballot.user_id)
          FILTER (WHERE NOT p.is_anonymous) AS "voterIds"
      FROM moviemo.group_poll_ballots ballot WHERE ballot.candidate_id = c.id
    ) counts
    WHERE c.group_id = $1 AND ($2::uuid IS NULL OR c.poll_id = $2::uuid)
    ORDER BY c.created_at, c.id`,
    [groupId, pollId, userId],
  );
  return polls.rows.map((poll) =>
    formatPollForViewer(poll, candidates.rows.filter((candidate) => candidate.pollId === poll.id)),
  );
}

function formatPollForViewer(poll: PollRow, candidates: CandidateRow[]): GroupPoll {
  const canSeeResults = poll.isClosed || candidates.some((candidate) => candidate.isMyVote);
  const canSeeVoters = canSeeResults && !poll.isAnonymous;
  return {
    ...poll,
    closesAt: poll.closesAt?.toISOString() ?? null,
    watchedAt: poll.watchedAt?.toISOString() ?? null,
    candidates: candidates.map((candidate) => ({
      id: candidate.id,
      movie: candidate.movie,
      addedById: candidate.addedById,
      addedByName: candidate.addedByName,
      isMyVote: candidate.isMyVote,
      voteCount: canSeeResults ? candidate.voteCount : null,
      voterIds: canSeeVoters ? candidate.voterIds ?? [] : null,
    })),
  };
}

async function requirePoll(
  client: DatabaseClient,
  groupId: string,
  userId: string,
  pollId: string,
) {
  const [poll] = await readGroupPolls(client, groupId, userId, pollId);
  if (!poll) throw pollNotFound();
  return poll;
}

function requireOpenPoll(poll: GroupPoll) {
  if (poll.isClosed) {
    throw new ApiError(409, "POLL_CLOSED", "이미 마감한 투표예요.");
  }
}

function requirePollManager(poll: GroupPoll) {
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
    `INSERT INTO moviemo.group_polls
       (id, group_id, creator_id, title, allows_multiple, closes_at, is_anonymous)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      pollId, action.groupId, userId, action.title,
      action.allowsMultiple, action.closesAt, action.isAnonymous ?? false,
    ],
  );
  return { id: pollId };
}

async function addCandidate(
  client: DatabaseClient,
  userId: string,
  action: Extract<GroupPollAction, { action: "addPollCandidate" }>,
) {
  const inserted = await client.query(
    `INSERT INTO moviemo.group_poll_candidates(id, group_id, poll_id, added_by, movie)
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
  poll: GroupPoll,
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
    "DELETE FROM moviemo.group_poll_ballots WHERE poll_id = $1 AND user_id = $2",
    [poll.id, userId],
  );
  for (const candidateId of action.candidateIds) {
    await client.query(
      `INSERT INTO moviemo.group_poll_ballots(group_id, poll_id, candidate_id, user_id)
      VALUES ($1, $2, $3, $4)`,
      [action.groupId, poll.id, candidateId, userId],
    );
  }
}

async function decideFilm(client: DatabaseClient, poll: GroupPoll, candidateId: string | null) {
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
    "UPDATE moviemo.group_polls SET decided_candidate_id = $2 WHERE id = $1",
    [poll.id, chosen.id],
  );
}

async function markWatched(
  client: DatabaseClient,
  groupId: string,
  userId: string,
  poll: GroupPoll,
  watcherIds: string[],
) {
  if (poll.watchedAt) return;
  const winner = findPollWinner(poll);
  if (!winner) {
    throw new ApiError(409, "POLL_NOT_DECIDED", "볼 영화를 먼저 정해 주세요.");
  }
  await client.query(
    "UPDATE moviemo.group_polls SET watched_at = now(), decided_candidate_id = $2 WHERE id = $1",
    [poll.id, winner.id],
  );
  // 같은 영화를 이미 기록했다면 기존 관람자 명단을 덮어쓰지 않는다.
  const { rows: [newShare] } = await client.query<{ id: string }>(
    `INSERT INTO moviemo.group_shares(id, group_id, author_id, movie, movie_category)
    SELECT $1, $2, $3, $4::jsonb, 'watched'
    WHERE NOT EXISTS (
      SELECT 1 FROM moviemo.group_shares
      WHERE group_id = $2 AND movie_category = 'watched' AND movie->>'id' = $4::jsonb->>'id'
    )
    RETURNING id`,
    [randomUUID(), groupId, userId, JSON.stringify(winner.movie)],
  );
  if (newShare) {
    await saveShareWatchers(client, groupId, newShare.id, watcherIds, userId);
  }
}

/** The caller has already checked that `userId` is a member of the group. */
export async function applyGroupPollAction(
  client: DatabaseClient,
  userId: string,
  action: GroupPollAction,
): Promise<{ id: string } | { ok: true }> {
  // One change at a time per group, so a vote cannot land on a poll that is just closing.
  await client.query("SELECT id FROM moviemo.friend_groups WHERE id = $1 FOR UPDATE", [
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
        `DELETE FROM moviemo.group_poll_candidates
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
      await client.query("UPDATE moviemo.group_polls SET closes_at = now() WHERE id = $1", [
        poll.id,
      ]);
      break;
    case "decidePoll":
      requirePollManager(poll);
      await decideFilm(client, poll, action.candidateId);
      break;
    case "markPollWatched":
      await markWatched(client, action.groupId, userId, poll, action.watcherIds ?? [userId]);
      break;
    case "deletePoll":
      requirePollManager(poll);
      await client.query("DELETE FROM moviemo.group_polls WHERE id = $1", [poll.id]);
      break;
  }
  return { ok: true };
}
