"use client";
import { useState } from "react";
import Image from "next/image";
import { Check } from "lucide-react";
import { BackIcon } from "@/components/ui/back-icon";
import { Modal } from "@/components/moviemo/ui";
import type { ArchiveMovie } from "@/lib/archive-movies";
import {
  countVotes,
  describePollDue,
  findLeadingCandidates,
  findPollWinner,
  formatPollDeadline,
} from "@/lib/group-poll";
import type { GroupAction, GroupMember, GroupPoll, GroupPollCandidate } from "@/types/group";
import { GroupMoviePicker } from "./group-movie-picker";
import { MemberFace } from "./member-face";
import panelStyles from "./groups-panel.module.css";
import styles from "./group-detail.module.css";

type PollActionRunner = (action: GroupAction) => Promise<boolean>;

interface PollViewProps {
  groupId: string;
  poll: GroupPoll;
  isSaving: boolean;
  onAction: PollActionRunner;
  onMovie: (movie: ArchiveMovie) => void;
  onDeleted: () => void;
}

/** Ending and deleting cannot be undone, so both ask once more. */
function ManageLinks({ groupId, poll, isSaving, onAction, onDeleted }: Omit<PollViewProps, "onMovie">) {
  const [confirming, setConfirming] = useState<"close" | "delete" | null>(null);
  if (!poll.canManage) return null;

  async function handleConfirm() {
    const action = confirming === "delete" ? "deletePoll" : "closePoll";
    const isDone = await onAction({ action, groupId, pollId: poll.id });
    if (!isDone) return;
    setConfirming(null);
    if (action === "deletePoll") onDeleted();
  }

  if (confirming) {
    return <div className={styles.links}>
      <p>{confirming === "delete" ? "후보와 표가 모두 사라져요. 삭제할까요?" : "지금 마감하면 더 투표할 수 없어요."}</p>
      <button type="button" className={styles.link} onClick={() => setConfirming(null)}>취소</button>
      <button type="button" className={styles.link} disabled={isSaving} onClick={() => void handleConfirm()}>
        {confirming === "delete" ? "삭제하기" : "지금 끝내기"}
      </button>
    </div>;
  }

  return <div className={styles.links}>
    {!poll.isClosed && <button type="button" className={styles.link} onClick={() => setConfirming("close")}>
      투표 지금 끝내기
    </button>}
    <button type="button" className={styles.link} onClick={() => setConfirming("delete")}>투표 삭제</button>
  </div>;
}

function CandidateRow({ candidate, membersById, isChosen, isMine, onToggle, onRemove, onMovie }: {
  candidate: GroupPollCandidate;
  membersById: Map<string, GroupMember>;
  isChosen: boolean;
  /** The viewer added this film, so they can take it out again. */
  isMine: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onMovie: (movie: ArchiveMovie) => void;
}) {
  const voterCount = countVotes(candidate);

  return <li className={styles.option}>
    <div className={styles.optionRow}>
      <button type="button" className={styles.optionPoster} aria-label={`${candidate.movie.title} 정보 보기`}
        onClick={() => onMovie(candidate.movie)}>
        <Image src={candidate.movie.poster || "/images/poster-placeholder.svg"} width={56} height={84} alt="" />
      </button>
      <button type="button" className={styles.pick} aria-pressed={isChosen} onClick={onToggle}>
        <span className={styles.pickText}>
          <strong>{candidate.movie.title}</strong>
          {candidate.addedByName && <small>
            {isMine ? "내가 넣음" : `${candidate.addedByName} 님이 넣음`}
          </small>}
          {voterCount > 0 && <span className={styles.voters}>
            {candidate.voterIds?.map((voterId) => {
              const voter = membersById.get(voterId);
              return voter && <MemberFace key={voterId} member={voter} />;
            })}
            {voterCount}표
          </span>}
        </span>
        <span className={styles.check} aria-hidden="true"><Check size={18} strokeWidth={3.5} /></span>
      </button>
    </div>
    {isMine && <button type="button" className={styles.remove} onClick={onRemove}>후보에서 빼기</button>}
  </li>;
}

function VotingView({ userId, members, onAddCandidate, ...props }: PollViewProps & {
  userId: string;
  members: GroupMember[];
  onAddCandidate: () => void;
}) {
  const { groupId, poll, isSaving, onAction, onMovie } = props;
  // Null until the viewer touches a film, so a refresh can still update the saved choice.
  const [draftIds, setDraftIds] = useState<string[] | null>(null);
  const membersById = new Map(members.map((member) => [member.id, member]));
  const savedIds = poll.candidates.filter((candidate) => candidate.isMyVote).map((candidate) => candidate.id);
  const chosenIds = (draftIds ?? savedIds).filter((chosenId) =>
    poll.candidates.some((candidate) => candidate.id === chosenId));
  const hasVoted = savedIds.length > 0;
  const isChanged = chosenIds.length !== savedIds.length
    || chosenIds.some((chosenId) => !savedIds.includes(chosenId));

  function toggleCandidate(candidateId: string) {
    if (chosenIds.includes(candidateId)) {
      setDraftIds(chosenIds.filter((chosenId) => chosenId !== candidateId));
    } else {
      setDraftIds(poll.allowsMultiple ? [...chosenIds, candidateId] : [candidateId]);
    }
  }

  async function handleVote() {
    const isSaved = await onAction({ action: "savePollVotes", groupId, pollId: poll.id, candidateIds: chosenIds });
    if (isSaved) setDraftIds(null);
  }

  function describeSubmit() {
    if (hasVoted) {
      if (!isChanged) return "투표했어요";
      return chosenIds.length ? "바꾼 대로 저장" : "투표 취소";
    }
    return chosenIds.length ? `${chosenIds.length}편에 투표하기` : "영화를 골라 주세요";
  }

  return <>
    <ul className={styles.options}>
      {poll.candidates.map((candidate) =>
        <CandidateRow key={candidate.id} candidate={candidate} membersById={membersById}
          isChosen={chosenIds.includes(candidate.id)} isMine={candidate.addedById === userId}
          onToggle={() => toggleCandidate(candidate.id)} onMovie={onMovie}
          onRemove={() => void onAction({
            action: "removePollCandidate", groupId, pollId: poll.id, candidateId: candidate.id,
          })} />)}
    </ul>
    <button type="button" className={styles.add} onClick={onAddCandidate}>＋ 후보 추가</button>
    <div className={styles.foot}>
      <button type="button" className={styles.main} disabled={isSaving || !isChanged}
        onClick={() => void handleVote()}>
        {describeSubmit()}
      </button>
      {!hasVoted && <div className={styles.links}><p>결과는 투표하면 보여요</p></div>}
      <ManageLinks {...props} />
    </div>
  </>;
}

function ClosedView(props: PollViewProps) {
  const { groupId, poll, isSaving, onAction, onMovie } = props;
  const [isPickingByHand, setPickingByHand] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const winner = findPollWinner(poll);
  const leaders = findLeadingCandidates(poll.candidates);

  async function handleDecide(candidateId: string | null) {
    const isDecided = await onAction({ action: "decidePoll", groupId, pollId: poll.id, candidateId });
    if (isDecided) setPickingByHand(false);
  }

  if (!poll.candidates.length) {
    return <>
      <p className={styles.empty}>후보 없이 마감했어요.</p>
      <ManageLinks {...props} />
    </>;
  }

  if (winner) {
    const canRedraw = poll.canManage && !poll.watchedAt && leaders.length > 1;
    return <>
      <div className={styles.winner}>
        <button type="button" className={styles.posterButton} onClick={() => onMovie(winner.movie)}>
          <Image className={styles.poster} src={winner.movie.poster || "/images/poster-placeholder.svg"}
            width={240} height={360} alt={`${winner.movie.title} 정보 보기`} />
        </button>
        <strong>{winner.movie.title}</strong>
      </div>
      <div className={styles.foot}>
        {poll.watchedAt
          ? <div className={styles.links}><p>함께 본 영화에 담았어요</p></div>
          : <button type="button" className={styles.main} disabled={isSaving}
            onClick={() => void onAction({ action: "markPollWatched", groupId, pollId: poll.id })}>
            함께 봤어요
          </button>}
        {canRedraw && <div className={styles.links}>
          <button type="button" className={styles.link} disabled={isSaving}
            onClick={() => void handleDecide(null)}>다시 뽑기</button>
        </div>}
        <ManageLinks {...props} />
      </div>
    </>;
  }

  return <>
    <div className={styles.tie}>
      {leaders.map((candidate) =>
        <button type="button" key={candidate.id} className={styles.tieFilm} disabled={!isPickingByHand}
          aria-pressed={pickedId === candidate.id} onClick={() => setPickedId(candidate.id)}>
          <Image className={styles.poster} src={candidate.movie.poster || "/images/poster-placeholder.svg"}
            width={160} height={240} alt="" />
          <strong>{candidate.movie.title}</strong>
          <span>{countVotes(candidate)}표</span>
        </button>)}
    </div>
    <div className={styles.foot}>
      {!poll.canManage && <div className={styles.links}><p>투표를 만든 사람이 고르면 정해져요</p></div>}
      {poll.canManage && <>
        <button type="button" className={styles.main} disabled={isSaving || (isPickingByHand && !pickedId)}
          onClick={() => void handleDecide(isPickingByHand ? pickedId : null)}>
          {isPickingByHand ? "이 영화로 정하기" : "랜덤으로 뽑기"}
        </button>
        <div className={styles.links}>
          <button type="button" className={styles.link} onClick={() => {
            setPickingByHand((value) => !value);
            setPickedId(null);
          }}>
            {isPickingByHand ? "랜덤으로 뽑을래요" : "직접 고를래요"}
          </button>
        </div>
      </>}
      <ManageLinks {...props} />
    </div>
  </>;
}

function AddCandidateView({ groupId, poll, isSaving, suggestions, onAction, onBack }: {
  groupId: string;
  poll: GroupPoll;
  isSaving: boolean;
  suggestions: ArchiveMovie[];
  onAction: PollActionRunner;
  onBack: () => void;
}) {
  const candidateMovieIds = new Set(poll.candidates.map((candidate) => candidate.movie.id));
  const unusedSuggestions = suggestions.filter((movie) => !candidateMovieIds.has(movie.id));

  async function handleSelect(movie: ArchiveMovie) {
    const isAdded = await onAction({ action: "addPollCandidate", groupId, pollId: poll.id, movie });
    if (isAdded) onBack();
  }

  return <>
    <button type="button" className={styles.backToVote} onClick={onBack}>
      <BackIcon /> 투표로
    </button>
    {unusedSuggestions.length > 0 && <>
      <span className={styles.label}>그룹에서 추천한 영화</span>
      <ul className={styles.suggestions}>
        {unusedSuggestions.map((movie) =>
          <li key={movie.id}>
            <button type="button" disabled={isSaving} onClick={() => void handleSelect(movie)}>
              <Image src={movie.poster || "/images/poster-placeholder.svg"} width={76} height={114} alt="" />
              <span>{movie.title}</span>
            </button>
          </li>)}
      </ul>
    </>}
    <div className={`${panelStyles.root} ${panelStyles.sheetScope}`}>
      <GroupMoviePicker isSaving={isSaving} onSelect={(movie) => void handleSelect(movie)} />
    </div>
  </>;
}

export function GroupPollSheet({ userId, groupId, poll, members, suggestions, isSaving, errorMessage, onAction, onMovie, onClose }: {
  userId: string;
  groupId: string;
  poll: GroupPoll;
  members: GroupMember[];
  suggestions: ArchiveMovie[];
  isSaving: boolean;
  errorMessage: string;
  onAction: PollActionRunner;
  onMovie: (movie: ArchiveMovie) => void;
  onClose: () => void;
}) {
  // A new poll has nothing to vote on yet, so it opens on the film search.
  const [isAddingCandidate, setAddingCandidate] = useState(!poll.isClosed && !poll.candidates.length);
  const viewProps = { groupId, poll, isSaving, onAction, onMovie, onDeleted: onClose };
  const winner = findPollWinner(poll);

  function describePoll() {
    if (poll.isClosed) {
      if (winner) return "이 영화를 보기로 결정했어요";
      return poll.voterCount ? "마감했어요 · 동점이에요" : "마감했어요";
    }
    const due = describePollDue(poll, new Date());
    return `${due.label} · ${formatPollDeadline(poll.closesAt)}`;
  }

  function renderView() {
    if (poll.isClosed) return <ClosedView {...viewProps} />;
    if (isAddingCandidate) {
      return <AddCandidateView groupId={groupId} poll={poll} isSaving={isSaving} suggestions={suggestions}
        onAction={onAction} onBack={() => setAddingCandidate(false)} />;
    }
    return <VotingView {...viewProps} userId={userId} members={members}
      onAddCandidate={() => setAddingCandidate(true)} />;
  }

  return <Modal title={poll.title} onClose={onClose}>
    <div className={styles.sheet}>
      <p className={styles.sheetNote}>
        {describePoll()}
        {!poll.isClosed && <>
          <br />{poll.allowsMultiple ? "여러 편 고를 수 있어요" : "한 편만 고를 수 있어요"}
        </>}
      </p>
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      {renderView()}
    </div>
  </Modal>;
}
