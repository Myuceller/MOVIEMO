"use client";
import Image from "next/image";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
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
  const title = share.movie ? share.movie.title : share.listTitle;

  if (share.authorId !== userId) {
    return <div className={styles.menu}>
      <SafetyActions iconOnly viewerId={userId} label={`${share.authorName}님의 ${title} 공유`}
        target={{ targetType: "group_post", targetUserId: share.authorId, targetId: share.id }} />
    </div>;
  }
  return <details className={styles.menu}>
    <summary aria-label={`${title} 더보기`}><MoreHorizontal size={18} aria-hidden="true" /></summary>
    <div className={styles.menuPopup}>
      <button type="button" disabled={isSaving} onClick={(event) => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        onRemove(share.id);
      }}>공유 취소</button>
    </div>
  </details>;
}

function FilmPoster({ movie, onMovie }: {
  movie: ArchiveMovie;
  onMovie: (movie: ArchiveMovie) => void;
}) {
  return <button type="button" className={styles.posterButton} aria-label={`${movie.title} 정보 보기`}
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
  const recommendations = shares.filter((share) => share.movieCategory === "recommendation");

  return <>
    <div className={styles.bar}>
      <span>추천 {recommendations.length}편</span>
      <button type="button" onClick={onAdd}>＋ 영화 추천</button>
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
    {!recommendations.length && <p className={styles.empty}>친구에게 보여주고 싶은 영화를 올려 보세요.</p>}
  </>;
}

export function GroupSharedLists({ shares, onAdd, onList, isLoadingList, onCancelList, ...menuProps }: {
  isLoadingList: boolean;
  onCancelList: () => void;
  shares: GroupShare[];
  onAdd: () => void;
  onList: (listId: string) => void;
} & Omit<ShareMenuProps, "share">) {
  const listShares = shares.filter((share) => share.listId !== null);

  return <>
    <div className={styles.bar}>
      {isLoadingList ? (
        <>
          <LoadingIndicator size="small" label="리스트를 불러오는 중…" />
          <button type="button" onClick={onCancelList}>취소</button>
        </>
      ) : (
        <>
          <span>리스트 {listShares.length}개</span>
          <button type="button" onClick={onAdd}>＋ 리스트 올리기</button>
        </>
      )}
    </div>
    {listShares.map((share) => <article key={share.id} className={styles.list}>
      <button type="button" className={styles.listOpen} onClick={() => share.listId && onList(share.listId)}>
        <span className={styles.stack} aria-hidden="true">
          {share.listPosters.map((poster, index) =>
            <Image key={`${index}-${poster}`} src={poster} width={44} height={66} alt="" />)}
          {!share.listPosters.length && <span />}
        </span>
        <span className={styles.listText}>
          <strong>{share.listTitle}</strong>
          <small>{share.listItemCount ?? 0}편 · {share.authorName}</small>
        </span>
      </button>
      <ShareMenu share={share} {...menuProps} />
    </article>)}
    {!listShares.length && <p className={styles.empty}>내가 만든 영화 리스트를 함께 볼 수 있어요.</p>}
  </>;
}
