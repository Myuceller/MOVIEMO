"use client";
import Image from "next/image";
import { ArrowRight, Check, ListVideo, MoreHorizontal } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { groupMovieCategoryLabels, type GroupMovieCategory } from "@/types/group-movie";
import type { GroupAction, GroupShare } from "@/types/group";
import type { GroupSection } from "@/lib/group-navigation";
import styles from "./groups-panel.module.css";

export type { GroupShare } from "@/types/group";

const sections: { id: GroupSection; label: string }[] = [
  { id: "recommendation", label: "추천 영화" },
  { id: "watchlist", label: "같이 볼 영화" },
  { id: "watched", label: "함께 본 영화" },
  { id: "lists", label: "공유 리스트" },
];

export function GroupShares({
  groupId,
  userId,
  shares,
  section,
  onSectionChange,
  onAddToSection,
  onMovie,
  onList,
  onAction,
  onVote,
  busy,
}: {
  groupId: string;
  userId: string;
  shares: GroupShare[];
  section: GroupSection;
  onSectionChange: (section: GroupSection) => void;
  onAddToSection: (section: GroupSection) => void;
  onMovie: (movie: ArchiveMovie) => void;
  onList: (listId: string) => void;
  onAction: (action: GroupAction) => Promise<boolean>;
  onVote: (groupId: string, shareId: string | null) => void;
  busy: boolean;
}) {
  const visibleShares = shares.filter((share) =>
    section === "lists" ? share.listId !== null : share.movieCategory === section,
  );

  function castVote(share: GroupShare) {
    onVote(groupId, share.myVote ? null : share.id);
  }

  function changeCategory(share: GroupShare, category: GroupMovieCategory) {
    void onAction({ action: "setMovieCategory", groupId, shareId: share.id, category });
  }

  return (
    <section aria-label="모임에 공유된 콘텐츠">
      <div className={styles.sectionTabs} role="group" aria-label="모임 공유 목록">
        {sections.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={section === item.id}
            onClick={() => onSectionChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {section === "watchlist" && (
        <p className={styles.voteHint}>한 사람당 한 표 · 다른 영화를 누르면 표가 바뀝니다</p>
      )}
      {visibleShares.length === 0 && (
        <div className={styles.emptyShares}>
          <p>아직 {section === "lists" ? "공유한 리스트" : groupMovieCategoryLabels[section]}가 없어요.</p>
          <button type="button" onClick={() => onAddToSection(section)}>
            ＋ {section === "lists" ? "리스트 공유하기" : `${groupMovieCategoryLabels[section]} 추가하기`}
          </button>
        </div>
      )}
      <div className={styles.shares}>
        {visibleShares.map((share) => (
          <article key={share.id} className={`${styles.share} ${styles.sharedCard}`}>
            <div className={styles.shareBody}>
              <button
                type="button"
                className={styles.shareIdentity}
                onClick={() => {
                  if (share.movie) onMovie(share.movie);
                  else if (share.listId) onList(share.listId);
                }}
                aria-label={`${share.movie ? share.movie.title : share.listTitle} ${share.movie ? "영화" : "리스트"} 보기`}
              >
                {share.movie ? (
                  <Image src={share.movie.poster} width={48} height={72} alt="" />
                ) : (
                  <span className={styles.sharedListIcon} aria-hidden="true"><ListVideo size={22} /></span>
                )}
                <span className={styles.shareIdentityText}>
                  <strong>{share.movie ? share.movie.title : share.listTitle}</strong>
                  <small>{share.listId && "리스트 · "}{share.authorName}님이 공유</small>
                </span>
                <ArrowRight size={16} aria-hidden="true" className={styles.shareDetailArrow} />
              </button>
              {share.note && <p className={styles.shareNoteText}>{share.note}</p>}
              {share.movie && <div className={styles.shareActions}>
                {section === "watchlist" && (
                  <button
                    type="button"
                    className={styles.voteButton}
                    aria-pressed={share.myVote}
                    disabled={busy}
                    onClick={() => castVote(share)}
                  >
                    {share.myVote ? "투표 취소" : "투표"} · {share.voteCount}표
                  </button>
                )}
                {(section === "recommendation" || section === "watched") && (
                  <button type="button" className={styles.moveMovie} disabled={busy}
                    onClick={() => changeCategory(share, "watchlist")}>
                    ＋ 같이 볼 영화
                  </button>
                )}
                {section === "watchlist" && (
                  <button type="button" className={styles.moveMovie} disabled={busy}
                    onClick={() => changeCategory(share, "watched")}>
                    <Check size={14} aria-hidden="true" /> 함께 봤어요
                  </button>
                )}
              </div>}
            </div>
            {share.authorId === userId && <details className={styles.shareMenu}>
              <summary aria-label={`${share.movie ? share.movie.title : share.listTitle} 더보기`}>
                <MoreHorizontal size={20} aria-hidden="true" />
              </summary>
              <div className={styles.shareMenuPopup}>
                <button type="button" disabled={busy} onClick={(event) => {
                  event.currentTarget.closest("details")?.removeAttribute("open");
                  void onAction({ action: "removeShare", groupId, shareId: share.id });
                }}>공유 취소</button>
              </div>
            </details>}
          </article>
        ))}
      </div>
    </section>
  );
}
