"use client";

import { useI18n } from "@moviemo/i18n/client";
import { getRecordDeletionDetails } from "@moviemo/domain/personal-archive";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Bookmark, Send } from "lucide-react";
import { MovieWatchAvailability, WatchAvailabilitySkeleton } from "@/components/movies/movie-watch-availability";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import { getAcceptedFriendIds, type AccountId, type FilmLog, type SceneState } from "@/lib/scene-store";
import { RecordEditorSkeleton } from "./record-editor-skeleton";
import type { RecordEditorProps } from "./record-editor";
import { Modal } from "./ui";
import { RecordView, RecordViewSkeleton } from "./record-view";
import styles from "./moviemo.module.css";
import design from "./record-design.module.css";

const RecordEditor = dynamic(() => import("./record-editor").then(module => module.RecordEditor), {
  loading: () => <RecordEditorSkeleton />,
});

/** Long TMDB synopses fold to three lines; the toggle only appears when the text really overflows. */
function MovieSynopsis({ text }: { text: string }) {
  const { t } = useI18n();
  const paragraphRef = useRef<HTMLParagraphElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const paragraph = paragraphRef.current;
    if (!paragraph || isExpanded) return;

    const measureOverflow = () => setHasOverflow(paragraph.scrollHeight - paragraph.clientHeight > 1);
    measureOverflow();
    const observer = new ResizeObserver(measureOverflow);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [text, isExpanded]);

  if (!text) return null;
  return (
    <div className={styles.filmSynopsis}>
      <p ref={paragraphRef} className={isExpanded ? undefined : styles.clampedSynopsis}>{text}</p>
      {(hasOverflow || isExpanded) && (
        <button
          type="button"
          className={styles.synopsisToggle}
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded(expanded => !expanded)}
        >
          {isExpanded ? t("접기") : t("더보기")}
        </button>
      )}
    </div>
  );
}

function RecordIntro({ movie, onRecommend }: { movie: Movie; onRecommend?: () => void }) {
  const { t } = useI18n();
  return (
    <div className={styles.filmIntro}>
      {/* The original poster URL is also used by the Canvas PNG exporter. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={movie.poster} alt={t("{title} 포스터", { title: movie.title })} />
      <div>
        {movie.originalTitle && movie.originalTitle !== movie.title && (
          <p className={styles.originalTitle}>{movie.originalTitle}</p>
        )}
        <p className={styles.muted} aria-busy={movie.source === "tmdb" && !movie.detailLoaded}>
          {movie.year ?? t("개봉일 미정")}{movie.director && ` · ${movie.director}`}
          <br />{movie.genres.map(genre => t(genre)).join(" / ")}
        </p>
        <MovieSynopsis text={movie.description} />
        {onRecommend && (
          <div className={styles.buttonRow}>
            <button type="button" className={styles.outlineButton} onClick={onRecommend}>
              <Send size={15} /> {t("친구에게 추천")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export type OpeningRecord = { movieId: string; movie?: Movie; showSavedRecord: boolean };

interface PendingRecordProps {
  pending: OpeningRecord;
  beforeClose: () => boolean;
  onClose: () => void;
}

type LeaveAction = "close" | "rewatch" | "recommend";

type RecordDialogProps = RecordEditorProps & {
  onDelete?: (entry: FilmLog) => Promise<void>;
  readOnly?: boolean;
  onLogin?: () => void;
  onClose: () => void;
  beforeClose?: () => boolean;
  onRecommend: () => void;
  /** 아직 기록하지 않은 영화를 보고 싶은 영화에 담습니다. */
  watchlist?: { saved: boolean; busy: boolean; onToggle: () => void };
};

export function RecordDialog(props: RecordDialogProps | PendingRecordProps) {
  const { t } = useI18n();
  const dirtyRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pendingAction, setPendingAction] = useState<LeaveAction | null>(null);
  const keepWritingButton = useRef<HTMLButtonElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<FilmLog | null>(null);
  const cancelDeleteButton = useRef<HTMLButtonElement>(null);
  // A saved record opens for reading first; the form only appears after choosing to edit.
  const [isEditing, setIsEditing] = useState(false);
  const [viewedId, setViewedId] = useState<string>();

  // Keep the same dialog open while the archive arrives, including focus and scroll.
  if ("pending" in props) {
    const { movie, showSavedRecord } = props.pending;
    const title = showSavedRecord ? t("나의 기록") : movie?.title ?? t("영화 기록");
    return (
      <Modal
        title={title}
        historyKey="moviemoMovie"
        beforeClose={props.beforeClose}
        onClose={props.onClose}
        wide
        scrollRef={scrollRef}
      >
        <span className="sr-only" role="status">{t("감상 기록을 불러오고 있어요")}</span>
        {showSavedRecord ? <RecordViewSkeleton movie={movie} /> : (
          <div inert aria-hidden="true">
            {movie && <RecordIntro movie={movie} />}
            <div className={styles.watchLater}>{t("보고 싶은 영화에 저장")}</div>
            {movie?.source === "tmdb" && <WatchAvailabilitySkeleton />}
            <RecordEditorSkeleton />
          </div>
        )}
      </Modal>
    );
  }

  const { readOnly = false, onLogin, onClose, onDelete, beforeClose, onRecommend, watchlist, ...editorProps } = props;
  const { movie, personal } = editorProps;
  const history = editorProps.state.logs.filter(log => log.userId === editorProps.state.userId && log.movieId === movie.id);
  const entry = editorProps.entry && (history.find(log => log.id === viewedId) ?? editorProps.entry);
  const viewed = !readOnly && personal && !isEditing ? entry : undefined;
  const deletion = deleteTarget && getRecordDeletionDetails(history, deleteTarget, t);

  async function confirmDeletion() {
    if (!onDelete || !deleteTarget || editorProps.saving) return;
    await onDelete(deleteTarget);
    setDeleteTarget(null);
  }

  function canLeaveRecord(action: LeaveAction) {
    if (editorProps.saving) return false;
    if (deleteTarget) {
      setDeleteTarget(null);
      return false;
    }
    if (pendingAction) {
      setPendingAction(null);
      return false;
    }
    if (!dirtyRef.current) return true;
    setPendingAction(action);
    return false;
  }

  function discardChanges() {
    if (editorProps.saving || !pendingAction) return;
    setPendingAction(null);
    switch (pendingAction) {
      case "close":
        if (beforeClose?.() !== false) onClose();
        break;
      case "rewatch":
        editorProps.onRewatch();
        break;
      case "recommend":
        onRecommend();
        break;
    }
  }

  return <>
    <Modal
      title={viewed ? t("나의 기록") : movie.title}
      historyKey="moviemoMovie"
      onClose={onClose}
      beforeClose={() => canLeaveRecord("close") && beforeClose?.() !== false}
      wide
      scrollRef={scrollRef}
    >
      {viewed ? <RecordView movie={movie} entry={viewed} history={history} onSelect={setViewedId} onRewatch={editorProps.onRewatch}
        onEdit={() => {
          scrollRef.current?.scrollTo(0, 0);
          setIsEditing(true);
        }} /> : <>
      <RecordIntro movie={movie} onRecommend={personal ? undefined : () => {
        if (canLeaveRecord("recommend")) onRecommend();
      }} />
      {history.length === 0 && watchlist && (
        <button type="button" className={styles.watchLater} aria-pressed={watchlist.saved} aria-disabled={watchlist.busy} onClick={watchlist.onToggle}>
          <Bookmark size={18} fill={watchlist.saved ? "currentColor" : "none"} aria-hidden="true" />
          {watchlist.saved ? t("보고 싶은 영화에 저장했어요") : t("보고 싶은 영화에 저장")}
        </button>
      )}
      {movie.source === "tmdb" && <MovieWatchAvailability key={movie.id} movieId={movie.id} title={movie.title} />}
      {readOnly ? (
        <div className={styles.guestNotice}>
          <p>{t("이 영화에 대한 별점과 감상을 남겨보세요.")}</p>
          <button className={styles.blackButton} onClick={onLogin}>{t("로그인하고 기록하기")}</button>
        </div>
      ) : (
        <RecordEditor {...editorProps} entry={entry} dirtyRef={dirtyRef}
          onRequestDelete={onDelete ? setDeleteTarget : undefined}
          onRewatch={() => { if (canLeaveRecord("rewatch")) editorProps.onRewatch(); }} />
      )}
      </>}
    </Modal>
    {deletion && (
      <Modal
        title={t("이 관람 기록을 삭제할까요?")}
        initialFocusRef={cancelDeleteButton}
        beforeClose={() => !editorProps.saving}
        onClose={() => setDeleteTarget(null)}
      >
        <div className={design.deleteSummary}>
          <strong>{movie.title}</strong>
          <span>{deletion.summary}</span>
        </div>
        <p className={design.deleteDescription}>{deletion.description} {t("삭제 후에는 복구할 수 없어요.")}</p>
        <div className={design.confirmActions}>
          <button type="button" ref={cancelDeleteButton} className={styles.outlineButton}
            disabled={editorProps.saving} onClick={() => setDeleteTarget(null)}>
            {t("취소")}
          </button>
          <button type="button" className={design.confirmDelete}
            disabled={editorProps.saving} onClick={confirmDeletion}>
            {editorProps.saving ? t("삭제 중…") : t("이 기록 삭제")}
          </button>
        </div>
      </Modal>
    )}
    {pendingAction && <Modal title={t("작성 중인 변경을 버릴까요?")} onClose={() => setPendingAction(null)} initialFocusRef={keepWritingButton}>
      <div className={styles.buttonRow}>
        <button ref={keepWritingButton} type="button" className={styles.blackButton} onClick={() => setPendingAction(null)}>{t("계속 쓰기")}</button>
        <button type="button" className={styles.outlineButton} disabled={editorProps.saving} onClick={discardChanges}>{t("변경 버리기")}</button>
      </div>
    </Modal>}
  </>;
}

export function RecommendDialog({ movie, state, onClose, onSend }: { movie: Movie; state: SceneState; onClose: () => void; onSend: (to: AccountId[], note: string) => void }) {
  const { t } = useI18n();
  const friends = getAcceptedFriendIds(state);
  const groups = state.groups.filter(g => g.members.includes(state.userId));
  const [target, setTarget] = useState(friends[0] ? `user:${friends[0]}` : groups[0] ? `group:${groups[0].id}` : "");
  const [note, setNote] = useState("");
  return <Modal title={t("이 영화, 네 생각이 났어.")} onClose={onClose}>
    <p className={styles.muted}>{t("〈{title}〉 추천을 보내요. · 예시 계정 간 체험", { title: movie.title })}</p>
    <form className={styles.recordForm} onSubmit={e => { e.preventDefault(); const recipients = target.startsWith("user:") ? [target.slice(5) as AccountId] : groups.find(g => g.id === target.slice(6))?.members.filter(id => id !== state.userId) ?? []; if (recipients.length) onSend(recipients, note); }}>
      <label className={styles.reviewLabel}>{t("누구에게 보낼까요?")}<select aria-label={t("추천 받을 친구 또는 그룹")} value={target} onChange={e => setTarget(e.target.value)} required><option value="" disabled>{t("친구 또는 그룹 선택")}</option>{friends.map(id => <option key={id} value={`user:${id}`}>{id}</option>)}{groups.map(g => <option key={g.id} value={`group:${g.id}`}>{g.name}  {t("· 그룹")}</option>)}</select></label>
      <label className={styles.reviewLabel}>{t("추천하는 이유")} <small>{t("선택")}</small><textarea aria-label={t("추천 메시지")} value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder={t("너 이 장면 좋아할 것 같아서.")} rows={4} /></label><button className={styles.redButton} disabled={!target}><Send size={17} />{t("추천 보내기")}</button>
    </form>
  </Modal>;
}
