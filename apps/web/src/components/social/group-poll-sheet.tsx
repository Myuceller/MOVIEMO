"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import Image from "next/image";
import { Check, Eye, EyeOff } from "lucide-react";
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
import { WatcherPicker } from "./watcher-picker";
import panelStyles from "./groups-panel.module.css";
import styles from "./group-detail.module.css";
import pollStyles from "./group-poll.module.css";

type PollActionRunner = (action: GroupAction) => Promise<boolean>;

interface PollViewProps {
  groupId: string;
  poll: GroupPoll;
  userId: string;
  members: GroupMember[];
  isSaving: boolean;
  onAction: PollActionRunner;
  onMovie: (movie: ArchiveMovie) => void;
  onDeleted: () => void;
}

/** Ending and deleting cannot be undone, so both ask once more. */
function ManageLinks({ groupId, poll, isSaving, onAction, onDeleted }: PollViewProps) {
  const { t } = useI18n();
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
      <p>{confirming === "delete" ? t("후보와 표가 모두 사라져요. 삭제할까요?") : t("지금 마감하면 더 투표할 수 없어요.")}</p>
      <button type="button" className={styles.link} onClick={() => setConfirming(null)}>{t("취소")}</button>
      <button type="button" className={styles.link} disabled={isSaving} onClick={() => void handleConfirm()}>
        {confirming === "delete" ? t("삭제하기") : t("지금 끝내기")}
      </button>
    </div>;
  }

  return <div className={styles.links}>
    {!poll.isClosed && <button type="button" className={styles.link} onClick={() => setConfirming("close")}>
      {t("투표 지금 끝내기")}
    </button>}
    <button type="button" className={styles.link} onClick={() => setConfirming("delete")}>{t("투표 삭제")}</button>
  </div>;
}

function VisibilityNotice({ poll }: { poll: GroupPoll }) {
  const { t } = useI18n();
  const VisibilityIcon = poll.isAnonymous ? EyeOff : Eye;
  return (
    <div className={pollStyles.notice} data-anonymous={poll.isAnonymous}>
      <VisibilityIcon size={17} aria-hidden="true" />
      <div>
        <strong>{poll.isAnonymous ? t("익명 투표") : t("공개 투표")}</strong>
        <p>
          {poll.isAnonymous
            ? t("투표하면 영화별 득표수를 볼 수 있어요. 마감 후에도 누가 어떤 영화를 골랐는지는 공개되지 않아요.")
            : t("투표하면 서로의 선택을 볼 수 있어요. 마감 후에는 모든 그룹원이 내 선택을 볼 수 있어요.")}
        </p>
      </div>
    </div>
  );
}

function getVoterNames(candidate: GroupPollCandidate, namesById: Map<string, string>) {
  return candidate.voterIds?.map((voterId) => namesById.get(voterId)).filter(Boolean).join(" · ");
}

function CandidateRow({ candidate, voterNames, isChosen, isMine, onToggle, onRemove, onMovie }: {
  candidate: GroupPollCandidate;
  voterNames?: string;
  isChosen: boolean;
  /** The viewer added this film, so they can take it out again. */
  isMine: boolean;
  onToggle: () => void;
  onRemove: () => void;
  onMovie: (movie: ArchiveMovie) => void;
}) {
  const { t } = useI18n();
  return <li className={styles.option}>
    <div className={styles.optionRow}>
      <button type="button" className={styles.optionPoster} aria-label={t("{title} 정보 보기", { title: candidate.movie.title })}
        onClick={() => onMovie(candidate.movie)}>
        <Image src={candidate.movie.poster || "/images/poster-placeholder.svg"} width={56} height={84} alt="" />
      </button>
      <button type="button" className={styles.pick} aria-pressed={isChosen} onClick={onToggle}>
        <span className={styles.pickText}>
          <strong>{candidate.movie.title}</strong>
          {candidate.addedByName && <small>
            {isMine ? t("내가 넣음") : t("{addedByName} 님이 넣음", { addedByName: candidate.addedByName })}
          </small>}
          {candidate.voteCount != null && (
            <span className={pollStyles.votes}>
              <b>{t("{count}표", { count: candidate.voteCount })}</b>
              {voterNames && <span>{voterNames}</span>}
            </span>
          )}
        </span>
        <span className={styles.check} aria-hidden="true"><Check size={18} strokeWidth={3.5} /></span>
      </button>
    </div>
    {isMine && <button type="button" className={styles.remove} onClick={onRemove}>{t("후보에서 빼기")}</button>}
  </li>;
}

function VotingView({ onAddCandidate, ...props }: PollViewProps & {
  onAddCandidate: () => void;
}) {
  const { t } = useI18n();
  const { groupId, userId, members, poll, isSaving, onAction, onMovie } = props;
  // Null until the viewer touches a film, so a refresh can still update the saved choice.
  const [draftIds, setDraftIds] = useState<string[] | null>(null);
  const namesById = new Map(members.map((member) => [member.id, member.name]));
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
      if (!isChanged) return t("투표했어요");
      return chosenIds.length ? t("바꾼 대로 저장") : t("투표 취소");
    }
    return chosenIds.length ? t("{count}편에 투표하기", { count: chosenIds.length }) : t("영화를 골라 주세요");
  }

  return <>
    <VisibilityNotice poll={poll} />
    <ul className={styles.options}>
      {poll.candidates.map((candidate) =>
        <CandidateRow key={candidate.id} candidate={candidate}
          voterNames={poll.isAnonymous ? undefined : getVoterNames(candidate, namesById)}
          isChosen={chosenIds.includes(candidate.id)} isMine={candidate.addedById === userId}
          onToggle={() => toggleCandidate(candidate.id)} onMovie={onMovie}
          onRemove={() => void onAction({
            action: "removePollCandidate", groupId, pollId: poll.id, candidateId: candidate.id,
          })} />)}
    </ul>
    <button type="button" className={styles.add} onClick={onAddCandidate}>{t("＋ 후보 추가")}</button>
    <div className={styles.foot}>
      <button type="button" className={styles.main} disabled={isSaving || !isChanged}
        onClick={() => void handleVote()}>
        {describeSubmit()}
      </button>
      <ManageLinks {...props} />
    </div>
  </>;
}

function PollResults({ poll, members }: Pick<PollViewProps, "poll" | "members">) {
  const { t } = useI18n();
  const namesById = new Map(members.map((member) => [member.id, member.name]));
  const candidates = [...poll.candidates].sort((left, right) => countVotes(right) - countVotes(left));

  return (
    <section className={pollStyles.results} aria-label={t("후보별 결과")}>
      <h3>{t("투표 결과")}{" "}<span>{t("{count}명 참여", { count: poll.voterCount })}</span></h3>
      <ul>
        {candidates.map((candidate) => {
          const voterNames = poll.isAnonymous ? undefined : getVoterNames(candidate, namesById);
          return (
            <li key={candidate.id}>
              <div className={pollStyles.resultRow}>
                <strong>{candidate.movie.title}</strong>
                <b>{t("{count}표", { count: countVotes(candidate) })}</b>
              </div>
              <meter
                min={0}
                max={Math.max(1, poll.voterCount)}
                value={countVotes(candidate)}
                aria-hidden="true"
              />
              {voterNames && <p>{voterNames}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function RecordAttendance({
  groupId, userId, members, poll, isSaving, onAction, onBack,
}: PollViewProps & { onBack: () => void }) {
  const { t } = useI18n();
  const [watcherIds, setWatcherIds] = useState([userId]);

  return (
    <>
      <button type="button" className={styles.backToVote} onClick={onBack} disabled={isSaving}>
        <BackIcon /> {" "}{t("투표 결과로")}
      </button>
      <WatcherPicker
        userId={userId}
        members={members}
        watcherIds={watcherIds}
        onChange={setWatcherIds}
        disabled={isSaving}
      />
      <div className={styles.foot}>
        <button
          type="button"
          className={styles.main}
          disabled={isSaving}
          onClick={() => void onAction({ action: "markPollWatched", groupId, pollId: poll.id, watcherIds })}
        >
          {t("함께 본 영화에 담기")}
        </button>
      </div>
    </>
  );
}

function ClosedView({ watchedMovieIds, ...props }: PollViewProps & { watchedMovieIds: string[] }) {
  const { t } = useI18n();
  const { groupId, poll, isSaving, onAction, onMovie } = props;
  const [isPickingByHand, setPickingByHand] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [recordingCandidateId, setRecordingCandidateId] = useState<string | null>(null);
  const winner = findPollWinner(poll);
  const leaders = findLeadingCandidates(poll.candidates);

  async function handleDecide(candidateId: string | null) {
    const isDecided = await onAction({ action: "decidePoll", groupId, pollId: poll.id, candidateId });
    if (isDecided) setPickingByHand(false);
  }

  if (!poll.candidates.length) {
    return <>
      <p className={styles.empty}>{t("후보 없이 마감했어요.")}</p>
      <ManageLinks {...props} />
    </>;
  }

  if (winner) {
    const canRedraw = poll.canManage && !poll.watchedAt && leaders.length > 1;
    const hasExistingRecord = watchedMovieIds.includes(winner.movie.id);
    const isRecording = !poll.watchedAt && !hasExistingRecord && recordingCandidateId === winner.id;

    function handleRecord(candidateId: string) {
      if (hasExistingRecord) {
        void onAction({ action: "markPollWatched", groupId, pollId: poll.id });
        return;
      }
      setRecordingCandidateId(candidateId);
    }

    if (isRecording) {
      return (
        <>
          <strong className={pollStyles.movieTitle}>{winner.movie.title}</strong>
          <RecordAttendance {...props} onBack={() => setRecordingCandidateId(null)} />
        </>
      );
    }
    return <>
      <button
        type="button"
        className={pollStyles.winner}
        aria-label={t("{title} 정보 보기", { title: winner.movie.title })}
        onClick={() => onMovie(winner.movie)}
      >
        <Image src={winner.movie.poster || "/images/poster-placeholder.svg"} width={84} height={126} alt="" />
        <strong>{winner.movie.title}</strong>
        <span aria-hidden="true">›</span>
      </button>
      <PollResults poll={poll} members={props.members} />
      {!poll.watchedAt && hasExistingRecord && (
        <p className={styles.note}>{t("이미 함께 본 영화예요. 기존 관람자 명단은 그대로 유지돼요.")}</p>
      )}
      <div className={styles.foot}>
        {poll.watchedAt
          ? <div className={styles.links}><p>{t("함께 본 영화에 담았어요")}</p></div>
          : <button type="button" className={styles.main} disabled={isSaving}
            onClick={() => handleRecord(winner.id)}>
            {t("함께 봤어요")}
          </button>}
        {canRedraw && <div className={styles.links}>
          <button type="button" className={styles.link} disabled={isSaving}
            onClick={() => void handleDecide(null)}>{t("다시 뽑기")}</button>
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
          <span>{t("{count}표", { count: countVotes(candidate) })}</span>
        </button>)}
    </div>
    <PollResults poll={poll} members={props.members} />
    <div className={styles.foot}>
      {!poll.canManage && <div className={styles.links}><p>{t("투표를 만든 사람이 고르면 정해져요")}</p></div>}
      {poll.canManage && <>
        <button type="button" className={styles.main} disabled={isSaving || (isPickingByHand && !pickedId)}
          onClick={() => void handleDecide(isPickingByHand ? pickedId : null)}>
          {isPickingByHand ? t("이 영화로 정하기") : t("랜덤으로 뽑기")}
        </button>
        <div className={styles.links}>
          <button type="button" className={styles.link} onClick={() => {
            setPickingByHand((value) => !value);
            setPickedId(null);
          }}>
            {isPickingByHand ? t("랜덤으로 뽑을래요") : t("직접 고를래요")}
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
  const { t } = useI18n();
  const candidateMovieIds = new Set(poll.candidates.map((candidate) => candidate.movie.id));
  const unusedSuggestions = suggestions.filter((movie) => !candidateMovieIds.has(movie.id));

  async function handleSelect(movie: ArchiveMovie) {
    const isAdded = await onAction({ action: "addPollCandidate", groupId, pollId: poll.id, movie });
    if (isAdded) onBack();
  }

  return <>
    <button type="button" className={styles.backToVote} onClick={onBack}>
      <BackIcon /> {" "}{t("투표로")}
    </button>
    {poll.isAnonymous && (
      <p className={pollStyles.authorNote}>{t("익명 투표에서도 후보를 올린 사람의 이름은 그룹에 보여요.")}</p>
    )}
    {unusedSuggestions.length > 0 && <>
      <span className={styles.label}>{t("그룹에서 추천한 영화")}</span>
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

export function GroupPollSheet({ userId, groupId, poll, members, suggestions, watchedMovieIds = [], isSaving, errorMessage, onAction, onMovie, onClose }: {
  userId: string;
  groupId: string;
  poll: GroupPoll;
  members: GroupMember[];
  suggestions: ArchiveMovie[];
  watchedMovieIds?: string[];
  isSaving: boolean;
  errorMessage: string;
  onAction: PollActionRunner;
  onMovie: (movie: ArchiveMovie) => void;
  onClose: () => void;
}) {
  const { locale, t } = useI18n();
  // A new poll has nothing to vote on yet, so it opens on the film search.
  const [isAddingCandidate, setAddingCandidate] = useState(!poll.isClosed && !poll.candidates.length);
  const viewProps = { groupId, userId, members, poll, isSaving, onAction, onMovie, onDeleted: onClose };
  const winner = findPollWinner(poll);

  function describePoll() {
    if (poll.isClosed) {
      if (winner) return t("이 영화를 보기로 결정했어요");
      return poll.voterCount ? t("마감했어요 · 동점이에요") : t("마감했어요");
    }
    const due = describePollDue(poll, new Date());
    if (locale === "ko") return `${due.label} · ${formatPollDeadline(poll.closesAt)}`;
    if (!poll.closesAt) return t("만든 사람이 끝낼 때까지");
    const date = new Date(poll.closesAt).toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    });
    return t("{date} 마감", { date });
  }

  function renderView() {
    if (poll.isClosed) return <ClosedView {...viewProps} watchedMovieIds={watchedMovieIds} />;
    if (isAddingCandidate) {
      return <AddCandidateView groupId={groupId} poll={poll} isSaving={isSaving} suggestions={suggestions}
        onAction={onAction} onBack={() => setAddingCandidate(false)} />;
    }
    return <VotingView {...viewProps}
      onAddCandidate={() => setAddingCandidate(true)} />;
  }

  return <Modal title={poll.title} onClose={onClose}>
    <div className={styles.sheet}>
      <p className={styles.sheetNote}>
        {(poll.isClosed || isAddingCandidate) && (
          <span className={pollStyles.badge} data-anonymous={poll.isAnonymous}>
            {poll.isAnonymous ? t("익명 투표") : t("공개 투표")}
          </span>
        )}
        {describePoll()}
        {!poll.isClosed && <>
          <br />{poll.allowsMultiple ? t("여러 편 고를 수 있어요") : t("한 편만 고를 수 있어요")}
        </>}
      </p>
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      {renderView()}
    </div>
  </Modal>;
}
