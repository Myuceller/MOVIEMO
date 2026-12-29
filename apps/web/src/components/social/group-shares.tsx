"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { SafetyActions } from "./safety-actions";
import { MoreHorizontal } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { GroupMember, GroupShare } from "@/types/group";
import { MemberFace } from "./member-face";
import styles from "./group-detail.module.css";

interface ShareMenuProps {
  share: GroupShare;
  userId: string;
  isSaving: boolean;
  onRemove: (shareId: string) => void;
}

/** Only the member who shared something can take it back. */
function ShareMenu({ share, userId, isSaving, onRemove }: ShareMenuProps) {
  const { t } = useI18n();
  const title = share.movie?.title ?? share.listTitle ?? t("영화 리스트");

  if (share.authorId !== userId) {
    return <div className={styles.menu}>
      <SafetyActions iconOnly viewerId={userId} label={t("{authorName}님의 {title} 공유", { authorName: share.authorName, title })}
        target={{ targetType: "group_post", targetUserId: share.authorId, targetId: share.id }} />
    </div>;
  }
  return <details className={styles.menu}>
    <summary aria-label={t("{title} 더보기", { title })}><MoreHorizontal size={18} aria-hidden="true" /></summary>
    <div className={styles.menuPopup}>
      <button type="button" disabled={isSaving} onClick={(event) => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        onRemove(share.id);
      }}>{t("공유 취소")}</button>
    </div>
  </details>;
}

function FilmPoster({ movie, onMovie }: {
  movie: ArchiveMovie;
  onMovie: (movie: ArchiveMovie) => void;
}) {
  const { t } = useI18n();
  return <button type="button" className={styles.posterButton} aria-label={t("{title} 정보 보기", { title: movie.title })}
    onClick={() => onMovie(movie)}>
    <Image className={styles.poster} src={movie.poster || "/images/poster-placeholder.svg"}
      width={240} height={360} alt="" />
  </button>;
}

export function GroupRecommendations({ shares, members, onAdd, onMovie, ...menuProps }: {
  shares: GroupShare[];
  members: GroupMember[];
  onAdd: () => void;
  onMovie: (movie: ArchiveMovie) => void;
} & Omit<ShareMenuProps, "share">) {
  const { t } = useI18n();
  const recommendations = shares.filter((share) => share.movieCategory === "recommendation");

  return <>
    <div className={styles.bar}>
      <span>{t("추천 {count}편", { count: recommendations.length })}</span>
      <button type="button" onClick={onAdd}>{t("＋ 영화 추천")}</button>
    </div>
    <div className={styles.picks}>
      {recommendations.map((share) => {
        // The author may have left the group since sharing.
        const author = members.find((member) => member.id === share.authorId)
          ?? { id: share.authorId, name: share.authorName, avatarUrl: null };
        return share.movie && <article key={share.id} className={styles.film}>
          <FilmPoster movie={share.movie} onMovie={onMovie} />
          {share.note && <p className={styles.say}>{share.note}</p>}
          <div className={styles.filmActions}>
            <p className={styles.by}><MemberFace member={author} />{share.authorName}</p>
            <ShareMenu share={share} {...menuProps} />
          </div>
        </article>;
      })}
    </div>
    {!recommendations.length && <p className={styles.empty}>{t("친구에게 보여주고 싶은 영화를 올려 보세요.")}</p>}
  </>;
}

export function GroupSharedLists({ shares, onAdd, onList, ...menuProps }: {
  shares: GroupShare[];
  onAdd: () => void;
  onList: (shareId: string) => void;
} & Omit<ShareMenuProps, "share">) {
  const { t } = useI18n();
  const listShares = shares.filter((share) => share.listId !== null);

  return <>
    <div className={styles.bar}>
      <span>{t("리스트 {count}개", { count: listShares.length })}</span>
      <button type="button" onClick={onAdd}>{t("＋ 리스트 올리기")}</button>
    </div>
    {listShares.map((share) => <article key={share.id} className={styles.list}>
      <button type="button" id={`group-share-${share.id}`} className={styles.listOpen} onClick={() => onList(share.id)}>
        <span className={styles.stack} aria-hidden="true">
          {share.listPosters.map((poster, index) =>
            <Image key={`${index}-${poster}`} src={poster} width={44} height={66} alt="" />)}
          {!share.listPosters.length && <span />}
        </span>
        <span className={styles.listText}>
          <strong>{share.listTitle}</strong>
          <small>{t("{count}편", { count: share.listItemCount ?? 0 })} · {share.authorName}</small>
        </span>
      </button>
      <ShareMenu share={share} {...menuProps} />
    </article>)}
    {!listShares.length && <p className={styles.empty}>{t("내가 만든 영화 리스트를 함께 볼 수 있어요.")}</p>}
  </>;
}
