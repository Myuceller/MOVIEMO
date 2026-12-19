/** Rules and wording for group polls, shared by the server and the group screen. */

const DEADLINE_HOUR = 18;
const DAY_MS = 24 * 60 * 60 * 1000;

interface CountedCandidate {
  id: string;
  voterIds: string[] | null;
}

interface DecidablePoll<Candidate extends CountedCandidate> {
  isClosed: boolean;
  decidedCandidateId: string | null;
  candidates: Candidate[];
}

export function countVotes(candidate: CountedCandidate): number {
  return candidate.voterIds?.length ?? 0;
}

/** The films with the most votes. Every film leads while nobody has voted. */
export function findLeadingCandidates<Candidate extends CountedCandidate>(
  candidates: Candidate[],
): Candidate[] {
  const mostVotes = Math.max(0, ...candidates.map(countVotes));
  return candidates.filter((candidate) => countVotes(candidate) === mostVotes);
}

/** The film a closed poll settled on, or null while a tie still needs a choice. */
export function findPollWinner<Candidate extends CountedCandidate>(
  poll: DecidablePoll<Candidate>,
): Candidate | null {
  if (!poll.isClosed) return null;
  const decided = poll.candidates.find((candidate) => candidate.id === poll.decidedCandidateId);
  if (decided) return decided;
  const leaders = findLeadingCandidates(poll.candidates);
  return leaders.length === 1 && countVotes(leaders[0]) > 0 ? leaders[0] : null;
}

/** A poll moves to the past once it was watched, or ended without any film. */
export function isPastPoll(poll: {
  isClosed: boolean;
  watchedAt: string | null;
  candidates: unknown[];
}): boolean {
  return poll.watchedAt !== null || (poll.isClosed && poll.candidates.length === 0);
}

/** Polls with the nearest deadline come first; polls without one come last. */
export function sortPollsByDeadline<Poll extends { closesAt: string | null }>(polls: Poll[]): Poll[] {
  function deadlineTime(poll: Poll) {
    return poll.closesAt ? Date.parse(poll.closesAt) : Number.MAX_SAFE_INTEGER;
  }
  return [...polls].sort((leftPoll, rightPoll) => deadlineTime(leftPoll) - deadlineTime(rightPoll));
}

export function deadlineAfterDays(dayCount: number, now: Date): Date {
  const deadline = new Date(now);
  deadline.setDate(deadline.getDate() + dayCount);
  deadline.setHours(DEADLINE_HOUR, 0, 0, 0);
  return deadline;
}

/** `dateValue` is the `yyyy-mm-dd` text of a date input, read in local time. */
export function deadlineOnDate(dateValue: string): Date | null {
  const [year, month, day] = dateValue.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, DEADLINE_HOUR);
}

export function describePollDue(
  poll: { closesAt: string | null; isClosed: boolean },
  now: Date,
): { label: string; isSoon: boolean } {
  if (poll.isClosed) return { label: "마감", isSoon: false };
  if (!poll.closesAt) return { label: "마감 없음", isSoon: false };

  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayCount = Math.round(
    (startOfDay(new Date(poll.closesAt)).getTime() - startOfDay(now).getTime()) / DAY_MS,
  );
  if (dayCount <= 0) return { label: "오늘 마감", isSoon: true };
  return { label: `D-${dayCount}`, isSoon: dayCount === 1 };
}

export function formatPollDeadline(closesAt: string | null): string {
  if (!closesAt) return "만든 사람이 끝낼 때까지";
  const deadline = new Date(closesAt);
  const date = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric" }).format(deadline);
  const time = new Intl.DateTimeFormat("ko-KR", {
    hour: "numeric",
    minute: deadline.getMinutes() ? "2-digit" : undefined,
  }).format(deadline);
  return `${date} ${time} 마감`;
}
