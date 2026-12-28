"use client";
import Image from "next/image";
import { Eye, EyeOff } from "lucide-react";
import {
  countVotes,
  describePollDue,
  findLeadingCandidates,
  findPollWinner,
  isPastPoll,
  sortPollsByDeadline,
} from "@/lib/group-poll";
import type { GroupPoll } from "@/types/group";
import styles from "./group-detail.module.css";
import pollStyles from "./group-poll.module.css";

const SHOWN_COVER_COUNT = 4;

function describeStanding(poll: GroupPoll): string | null {
  if (poll.isClosed) {
    const winner = findPollWinner(poll);
    if (winner) return `결정 · ${winner.movie.title}`;
    return poll.voterCount ? "동점이에요" : "아무도 투표하지 않았어요";
  }
  const hasVotes = poll.candidates.some((candidate) => countVotes(candidate) > 0);
  if (!hasVotes) return null;
  const leaders = findLeadingCandidates(poll.candidates);
  return leaders.length === 1 ? `1등 · ${leaders[0].movie.title}` : `${leaders.length}편이 동점`;
}

function describeAction(poll: GroupPoll, hasVoted: boolean): string {
  if (poll.isClosed) {
    return poll.canManage && !findPollWinner(poll) ? "영화 정하기" : "결과 보기";
  }
  if (!poll.candidates.length) return "후보 넣기";
  return hasVoted ? "투표 바꾸기" : "투표하기";
}

function PollCard({ poll, memberCount, onOpen }: {
  poll: GroupPoll;
  memberCount: number;
  onOpen: () => void;
}) {
  const hasVoted = poll.candidates.some((candidate) => candidate.isMyVote);
  const due = describePollDue(poll, new Date());
  const standing = describeStanding(poll);
  const hiddenCoverCount = poll.candidates.length - SHOWN_COVER_COUNT;
  const VisibilityIcon = poll.isAnonymous ? EyeOff : Eye;

  return <article className={styles.poll}>
    <div className={styles.pollTitle}>
      <div className={pollStyles.heading}>
        <h2>{poll.title}</h2>
        <span className={pollStyles.badge} data-anonymous={poll.isAnonymous}>
          <VisibilityIcon size={14} aria-hidden="true" />
          {poll.isAnonymous ? "익명 투표" : "공개 투표"}
        </span>
      </div>
      <span className={styles.due} data-soon={due.isSoon || undefined}>{due.label}</span>
    </div>
    <div className={styles.covers}>
      {poll.candidates.slice(0, SHOWN_COVER_COUNT).map((candidate) =>
        <Image key={candidate.id} src={candidate.movie.poster || "/images/poster-placeholder.svg"}
          width={62} height={93} alt={candidate.movie.title} />)}
      {hiddenCoverCount > 0 && <span>+{hiddenCoverCount}</span>}
      {!poll.candidates.length && <span className={styles.emptyCovers}>아직 후보가 없어요</span>}
    </div>
    <div className={styles.pollFoot}>
      <p>
        {standing && <strong>{standing}</strong>}
        {memberCount}명 중 {poll.voterCount}명 투표
      </p>
      <button type="button" className={styles.action} data-quiet={hasVoted || undefined} onClick={onOpen}>
        {describeAction(poll, hasVoted)}
      </button>
    </div>
  </article>;
}

export function GroupPollList({ polls, memberCount, onCreate, onOpen, onOpenPast }: {
  polls: GroupPoll[];
  memberCount: number;
  onCreate: () => void;
  onOpen: (pollId: string) => void;
  onOpenPast: () => void;
}) {
  const currentPolls = sortPollsByDeadline(polls.filter((poll) => !isPastPoll(poll)));
  const pastPollCount = polls.length - currentPolls.length;
  const openPollCount = currentPolls.filter((poll) => !poll.isClosed).length;

  return <>
    <div className={styles.bar}>
      <span>진행 중 {openPollCount}개</span>
      <button type="button" onClick={onCreate}>＋ 새 투표</button>
    </div>
    {currentPolls.map((poll) =>
      <PollCard key={poll.id} poll={poll} memberCount={memberCount} onOpen={() => onOpen(poll.id)} />)}
    {!currentPolls.length && <p className={styles.empty}>
      같이 볼 영화를 투표로 정해 보세요.
    </p>}
    {pastPollCount > 0 && <button type="button" className={styles.past} onClick={onOpenPast}>
      <span>지난 투표 {pastPollCount}</span>
      <span aria-hidden="true">›</span>
    </button>}
  </>;
}
