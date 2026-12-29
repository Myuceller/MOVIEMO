"use client";

import { useI18n } from "@moviemo/i18n/client";
import { SafetyActions } from "./safety-actions";
import { useState } from "react";
import Image from "next/image";
import { Modal } from "@/components/moviemo/ui";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { describeWatchers, formatWatchedDate } from "@/lib/group-watchers";
import type { GroupAction, GroupMember, GroupShare } from "@/types/group";
import { MemberFace } from "./member-face";
import { WatcherPicker } from "./watcher-picker";
import styles from "./group-detail.module.css";

const SHOWN_FACE_COUNT = 5;

/** The films the group watched together, each with who was there. */
export function GroupWatchedFilms({ shares, members, onAdd, onOpen }: {
  shares: GroupShare[];
  members: GroupMember[];
  onAdd: () => void;
  onOpen: (shareId: string) => void;
}) {
  const { locale, t } = useI18n();
  const watchedShares = shares.filter((share) => share.movieCategory === "watched");

  return <>
    <div className={styles.bar}>
      <span>{t("함께 본 영화 {count}편", { count: watchedShares.length })}</span>
      <button type="button" onClick={onAdd}>{t("＋ 영화 추가")}</button>
    </div>
    {watchedShares.map((share) => share.movie && <button type="button" key={share.id}
      className={styles.watchedRow} onClick={() => onOpen(share.id)}>
      <Image src={share.movie.poster || "/images/poster-placeholder.svg"} width={56} height={84} alt="" />
      <span className={styles.listText}>
        <strong>{share.movie.title}</strong>
        <small>{formatWatchedDate(share.createdAt, new Date(), locale)}</small>
        <span className={styles.watchedWith}>
          {share.watchers.length > 0 && <span className={styles.faces} aria-hidden="true">
            {share.watchers.slice(0, SHOWN_FACE_COUNT).map((watcher) =>
              <MemberFace key={watcher.id} member={watcher} />)}
          </span>}
          {describeWatchers(share.watchers, members, t)}
        </span>
      </span>
      <span className={styles.arrow} aria-hidden="true">›</span>
    </button>)}
    {!watchedShares.length && <p className={styles.empty}>{t("같이 본 영화가 여기에 쌓여요.")}</p>}
  </>;
}

interface GroupWatcherSheetProps {
  userId: string;
  groupId: string;
  share: GroupShare;
  members: GroupMember[];
  isSaving: boolean;
  errorMessage: string;
  onAction: (action: GroupAction) => Promise<boolean>;
  onMovie: (movie: ArchiveMovie) => void;
  onClose: () => void;
}

export function GroupWatcherSheet({
  userId,
  groupId,
  share,
  members,
  isSaving,
  errorMessage,
  onAction,
  onMovie,
  onClose,
}: GroupWatcherSheetProps) {
  const { locale, t } = useI18n();
  // 명단을 처음 연 시점의 상태를 유지해 다른 멤버가 스스로 빠진 뒤 덮어쓰지 않는다.
  const [expectedWatcherIds] = useState(() => share.watchers.map((watcher) => watcher.id));
  const [watcherIds, setWatcherIds] = useState(expectedWatcherIds);
  const [isConfirmingRemoval, setConfirmingRemoval] = useState(false);
  const movie = share.movie;
  if (!movie) return null;

  const isAuthor = share.authorId === userId;
  const isWatching = share.watchers.some((watcher) => watcher.id === userId);
  const formerMembers = share.watchers.filter((watcher) =>
    !members.some((member) => member.id === watcher.id));
  const hasChanged = expectedWatcherIds.length !== share.watchers.length
    || share.watchers.some((watcher) => !expectedWatcherIds.includes(watcher.id));

  async function saveAndClose(action: GroupAction) {
    if (await onAction(action)) onClose();
  }

  function saveWatchers() {
    return saveAndClose({
      action: "setShareWatchers",
      groupId,
      shareId: share.id,
      watcherIds,
      expectedWatcherIds,
    });
  }

  function removeSelf() {
    return saveAndClose({ action: "removeSelfFromWatchers", groupId, shareId: share.id });
  }

  return (
    <Modal title={isAuthor ? t("누구랑 봤어요?") : t("함께 본 사람")} onClose={onClose}>
      <div className={styles.sheet}>
        <p className={styles.sheetNote}>{movie.title} · {formatWatchedDate(share.createdAt, new Date(), locale)}</p>
        <SafetyActions viewerId={userId} label={t("{authorName}님의 {title} 기록", { authorName: share.authorName, title: movie.title })}
          target={{ targetType: "group_post", targetUserId: share.authorId, targetId: share.id }} onBlocked={onClose} />
        {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
        {isAuthor && hasChanged && !errorMessage && (
          <p role="alert" className={styles.alert}>
            {t("함께 본 사람이 바뀌었어요. 창을 닫고 다시 열어 새 명단을 확인해 주세요.")}
          </p>
        )}
        {isAuthor ? (
          <WatcherPicker
            userId={userId}
            members={[...members, ...formerMembers]}
            watcherIds={watcherIds}
            onChange={setWatcherIds}
            disabled={isSaving || hasChanged}
          />
        ) : (
          <>
            {share.watchers.map((watcher) => (
              <div key={watcher.id} className={styles.friendRow}>
                <MemberFace member={watcher} />
                <span className={styles.friendName}>{watcher.name}</span>
                {watcher.id === userId && <small>{t("나")}</small>}
              </div>
            ))}
            <div className={styles.links}>
              <p>{t("기록을 남긴 {name} 님이 명단을 수정할 수 있어요.", { name: share.authorName })}</p>
            </div>
          </>
        )}
        <div className={styles.links}>
          <button type="button" className={styles.link} onClick={() => onMovie(movie)}>
            {t("영화 정보 보기")}
          </button>
          {isAuthor && !isConfirmingRemoval && (
            <button
              type="button"
              className={styles.link}
              disabled={isSaving}
              onClick={() => setConfirmingRemoval(true)}
            >
              {t("기록 지우기")}
            </button>
          )}
          {isAuthor && isConfirmingRemoval && (
            <button
              type="button"
              className={styles.link}
              disabled={isSaving}
              onClick={() => void saveAndClose({ action: "removeShare", groupId, shareId: share.id })}
            >
              {t("한 번 더 누르면 지워져요")}
            </button>
          )}
        </div>
        {isAuthor && (
          <div className={styles.foot}>
            <button
              type="button"
              className={styles.main}
              disabled={isSaving || hasChanged}
              onClick={() => void saveWatchers()}
            >
              {t("명단 저장")}
            </button>
          </div>
        )}
        {!isAuthor && isWatching && (
          <div className={styles.foot}>
            <button
              type="button"
              className={styles.main}
              disabled={isSaving}
              onClick={() => void removeSelf()}
            >
              {t("명단에서 나만 빼기")}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
