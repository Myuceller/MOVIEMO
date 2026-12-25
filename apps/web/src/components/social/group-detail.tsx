"use client";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import { Modal } from "@/components/moviemo/ui";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { findPollWinner, isPastPoll } from "@/lib/group-poll";
import type { GroupSection } from "@/lib/group-navigation";
import type { GroupAction, GroupDetail, GroupPoll } from "@/types/group";
import { GroupDetailHeader } from "./group-detail-header";
import { GroupMembersSheet } from "./group-members-sheet";
import { GroupPollForm, type PollDraft } from "./group-poll-form";
import { GroupPollList } from "./group-poll-list";
import { GroupPollSheet } from "./group-poll-sheet";
import { GroupShareSheet, type GroupShareKind } from "./group-share-sheet";
import { GroupRecommendations, GroupSharedLists } from "./group-shares";
import { GroupWatchedFilms, GroupWatcherSheet } from "./group-watched";
import styles from "./group-detail.module.css";

type OpenSheet =
  | { type: "newPoll" }
  | { type: "poll"; pollId: string }
  | { type: "pastPolls" }
  | { type: "members" }
  | { type: "watchers"; shareId: string }
  | { type: "share"; kind: GroupShareKind };

const tabs: { id: GroupSection; label: string }[] = [
  { id: "polls", label: "투표" },
  { id: "recommendation", label: "추천" },
  { id: "watched", label: "함께 봄" },
  { id: "lists", label: "리스트" },
];

function PastPolls({ polls, onOpen, onClose }: {
  polls: GroupPoll[];
  onOpen: (pollId: string) => void;
  onClose: () => void;
}) {
  return <Modal title="지난 투표" onClose={onClose}>
    <div className={styles.sheet}>
      {polls.map((poll) => {
        const winner = findPollWinner(poll);
        return <button type="button" key={poll.id} className={styles.pastRow} onClick={() => onOpen(poll.id)}>
          {winner
            ? <Image src={winner.movie.poster || "/images/poster-placeholder.svg"} width={44} height={66} alt="" />
            : <span />}
          <span className={styles.listText}>
            <strong>{poll.title}</strong>
            <small>{winner ? `${winner.movie.title} · 함께 봤어요` : "후보 없이 끝났어요"}</small>
          </span>
        </button>;
      })}
    </div>
  </Modal>;
}

export function GroupDetailView({ userId, detail, section, photo, isSaving, errorMessage, isLoadingList, onSectionChange, onBack, onInvite, onLeave, onAction, onCreatePoll, onClearError, onMovie, onList, onCancelList }: {
  userId: string;
  detail: GroupDetail;
  section: GroupSection;
  photo: ReactNode;
  isSaving: boolean;
  errorMessage: string;
  isLoadingList: boolean;
  onSectionChange: (section: GroupSection) => void;
  onBack: () => void;
  onInvite: () => void;
  onLeave: () => void;
  onAction: (action: GroupAction) => Promise<boolean>;
  /** Resolves to the new poll's id, or null when it could not be saved. */
  onCreatePoll: (action: Extract<GroupAction, { action: "createPoll" }>) => Promise<string | null>;
  onClearError: () => void;
  onMovie: (movie: ArchiveMovie) => void;
  onList: (listId: string) => void;
  onCancelList: () => void;
}) {
  const [openSheet, setOpenSheet] = useState<OpenSheet | null>(null);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const groupId = detail.group.id;
  const selectedIndex = tabs.findIndex((tab) => tab.id === section);
  const hasPollToVote = detail.polls.some((poll) =>
    !poll.isClosed && poll.candidates.length > 0 && !poll.candidates.some((candidate) => candidate.isMyVote));
  const openPollId = openSheet?.type === "poll" ? openSheet.pollId : null;
  const openPoll = detail.polls.find((poll) => poll.id === openPollId);
  const openShareId = openSheet?.type === "watchers" ? openSheet.shareId : null;
  const openShare = detail.shares.find((share) => share.id === openShareId);
  const suggestions = detail.shares.flatMap((share) =>
    share.movie && share.movieCategory === "recommendation" ? [share.movie] : []);

  function showSheet(sheet: OpenSheet) {
    onClearError();
    setOpenSheet(sheet);
  }

  function closeSheet() {
    onClearError();
    setOpenSheet(null);
  }

  function selectTab(nextSection: GroupSection) {
    // A new tab starts from its top, not from wherever the last one was scrolled to.
    if (pageRef.current && tabBarRef.current) {
      const stuckFrom = pageRef.current.getBoundingClientRect().top + window.scrollY
        - tabBarRef.current.offsetHeight - 14;
      if (window.scrollY > stuckFrom) window.scrollTo({ top: stuckFrom, behavior: "instant" });
    }
    onSectionChange(nextSection);
  }

  async function handleCreatePoll(poll: PollDraft) {
    const pollId = await onCreatePoll({ action: "createPoll", groupId, ...poll });
    if (pollId) setOpenSheet({ type: "poll", pollId });
  }

  const shareProps = {
    userId,
    isSaving,
    onRemove: (shareId: string) => void onAction({ action: "removeShare", groupId, shareId }),
  };

  function renderTab() {
    if (section === "recommendation") {
      return <GroupRecommendations {...shareProps} shares={detail.shares} members={detail.members}
        onAdd={() => showSheet({ type: "share", kind: "recommendation" })} onMovie={onMovie} />;
    }
    if (section === "watched") {
      return <GroupWatchedFilms shares={detail.shares} members={detail.members}
        onAdd={() => showSheet({ type: "share", kind: "watched" })}
        onOpen={(shareId) => showSheet({ type: "watchers", shareId })} />;
    }
    if (section === "lists") {
      return <GroupSharedLists {...shareProps} shares={detail.shares}
        onAdd={() => showSheet({ type: "share", kind: "lists" })} onList={onList} />;
    }
    return <GroupPollList polls={detail.polls} memberCount={detail.members.length}
      onCreate={() => showSheet({ type: "newPoll" })}
      onOpen={(pollId) => showSheet({ type: "poll", pollId })}
      onOpenPast={() => showSheet({ type: "pastPolls" })} />;
  }

  return <div className={styles.screen}>
    <GroupDetailHeader groupName={detail.group.name} photo={photo} members={detail.members}
      onBack={onBack} onOpenMembers={() => showSheet({ type: "members" })} />
    {errorMessage && !openSheet && <p role="alert" className={styles.alert}>{errorMessage}</p>}
    <div ref={tabBarRef} className={styles.tabs} role="group" aria-label="그룹 화면 메뉴">
      {tabs.map((tab) => {
        const showsDot = tab.id === "polls" && hasPollToVote;
        return <button type="button" key={tab.id} aria-pressed={section === tab.id}
          aria-label={showsDot ? "투표, 아직 안 한 투표 있음" : undefined} onClick={() => selectTab(tab.id)}>
          {tab.label}
          {showsDot && <i className={styles.dot} aria-hidden="true" />}
        </button>;
      })}
      <i className={styles.tabLine} style={{ "--tab-index": selectedIndex } as CSSProperties} aria-hidden="true" />
    </div>
    {isLoadingList && <p>
      <LoadingIndicator size="small" label="리스트를 불러오는 중…" />{" "}
      <button type="button" onClick={onCancelList}>취소</button>
    </p>}
    <div ref={pageRef} key={section} className={styles.page}>{renderTab()}</div>

    {openSheet?.type === "newPoll" && <GroupPollForm isSaving={isSaving} errorMessage={errorMessage}
      onCreate={(poll) => void handleCreatePoll(poll)} onClose={closeSheet} />}
    {openPoll && <GroupPollSheet key={openPoll.id} userId={userId} groupId={groupId} poll={openPoll}
      watchedMovieIds={detail.shares.flatMap(share =>
        share.movie && share.movieCategory === "watched" ? [share.movie.id] : []
      )}
      members={detail.members} suggestions={suggestions} isSaving={isSaving} errorMessage={errorMessage}
      onAction={onAction} onMovie={onMovie} onClose={closeSheet} />}
    {openSheet?.type === "pastPolls" && <PastPolls polls={detail.polls.filter(isPastPoll)}
      onOpen={(pollId) => showSheet({ type: "poll", pollId })} onClose={closeSheet} />}
    {openSheet?.type === "members" && <GroupMembersSheet userId={userId} detail={detail} isSaving={isSaving}
      errorMessage={errorMessage} onAction={onAction} onLeave={onLeave} onClose={closeSheet}
      onInvite={() => {
        closeSheet();
        onInvite();
      }} />}
    {openShare && <GroupWatcherSheet key={openShare.id} userId={userId} groupId={groupId} share={openShare}
      members={detail.members} isSaving={isSaving} errorMessage={errorMessage}
      onAction={onAction} onMovie={onMovie} onClose={closeSheet} />}
    {openSheet?.type === "share" && (
      <GroupShareSheet
        key={groupId}
        kind={openSheet.kind}
        userId={userId}
        detail={detail}
        isSaving={isSaving}
        errorMessage={errorMessage}
        onAction={onAction}
        onClose={closeSheet}
      />
    )}
  </div>;
}
