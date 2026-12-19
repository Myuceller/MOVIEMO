"use client";
import { useState } from "react";
import Image from "next/image";
import { Check } from "lucide-react";
import { Modal } from "@/components/moviemo/ui";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { describeWatchers, formatWatchedDate } from "@/lib/group-watchers";
import type { GroupAction, GroupMember, GroupShare } from "@/types/group";
import { MemberFace } from "./member-face";
import styles from "./group-detail.module.css";

const SHOWN_FACE_COUNT = 5;

/** The films the group watched together, each with who was there. */
export function GroupWatchedFilms({ shares, members, onAdd, onOpen }: {
  shares: GroupShare[];
  members: GroupMember[];
  onAdd: () => void;
  onOpen: (shareId: string) => void;
}) {
  const watchedShares = shares.filter((share) => share.movieCategory === "watched");

  return <>
    <div className={styles.bar}>
      <span>함께 본 영화 {watchedShares.length}편</span>
      <button type="button" onClick={onAdd}>＋ 영화 추가</button>
    </div>
    {watchedShares.map((share) => share.movie && <button type="button" key={share.id}
      className={styles.watchedRow} onClick={() => onOpen(share.id)}>
      <Image src={share.movie.poster || "/images/poster-placeholder.svg"} width={56} height={84} alt="" />
      <span className={styles.listText}>
        <strong>{share.movie.title}</strong>
        <small>{formatWatchedDate(share.createdAt)}</small>
        <span className={styles.watchedWith}>
          {share.watchers.length > 0 && <span className={styles.faces} aria-hidden="true">
            {share.watchers.slice(0, SHOWN_FACE_COUNT).map((watcher) =>
              <MemberFace key={watcher.id} member={watcher} />)}
          </span>}
          {describeWatchers(share.watchers, members)}
        </span>
      </span>
      <span className={styles.arrow} aria-hidden="true">›</span>
    </button>)}
    {!watchedShares.length && <p className={styles.empty}>같이 본 영화가 여기에 쌓여요.</p>}
  </>;
}

/** Corrects who watched one film. */
export function GroupWatcherSheet({ userId, groupId, share, members, isSaving, errorMessage, onAction, onMovie, onClose }: {
  userId: string;
  groupId: string;
  share: GroupShare;
  members: GroupMember[];
  isSaving: boolean;
  errorMessage: string;
  onAction: (action: GroupAction) => Promise<boolean>;
  onMovie: (movie: ArchiveMovie) => void;
  onClose: () => void;
}) {
  const [watcherIds, setWatcherIds] = useState(() => share.watchers.map((watcher) => watcher.id));
  const [isConfirmingRemoval, setConfirmingRemoval] = useState(false);
  // Someone who watched and has since left stays in the list, so saving does not drop them.
  const formerMembers = share.watchers.filter((watcher) =>
    !members.some((member) => member.id === watcher.id));
  const movie = share.movie;
  if (!movie) return null;

  function toggleWatcher(watcherId: string) {
    setWatcherIds((selectedIds) => selectedIds.includes(watcherId)
      ? selectedIds.filter((selectedId) => selectedId !== watcherId)
      : [...selectedIds, watcherId]);
  }

  async function saveAndClose(action: GroupAction) {
    if (await onAction(action)) onClose();
  }

  return <Modal title="누구랑 봤어요?" onClose={onClose}>
    <div className={styles.sheet}>
      <p className={styles.sheetNote}>{movie.title} · {formatWatchedDate(share.createdAt)}</p>
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      {[...members, ...formerMembers].map((person) =>
        <button type="button" key={person.id} className={styles.friendRow}
          aria-pressed={watcherIds.includes(person.id)} onClick={() => toggleWatcher(person.id)}>
          <MemberFace member={person} />
          <span className={styles.friendName}>{person.name}</span>
          <span className={styles.check} aria-hidden="true"><Check size={18} strokeWidth={3.5} /></span>
        </button>)}
      <div className={styles.links}>
        <button type="button" className={styles.link} onClick={() => onMovie(movie)}>영화 정보 보기</button>
        {share.authorId === userId && !isConfirmingRemoval && <button type="button" className={styles.link}
          onClick={() => setConfirmingRemoval(true)}>기록 지우기</button>}
        {isConfirmingRemoval && <button type="button" className={styles.link} disabled={isSaving}
          onClick={() => void saveAndClose({ action: "removeShare", groupId, shareId: share.id })}>
          한 번 더 누르면 지워져요
        </button>}
      </div>
      <div className={styles.foot}>
        <button type="button" className={styles.main} disabled={isSaving}
          onClick={() => void saveAndClose({ action: "setShareWatchers", groupId, shareId: share.id, watcherIds })}>
          저장
        </button>
      </div>
    </div>
  </Modal>;
}
