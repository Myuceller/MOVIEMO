"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Clapperboard, AlignLeft, CalendarDays, Check, ChevronDown, Frame, Music2, Plus, X } from "lucide-react";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import { getLatestLogsByMovie, newId, themes, getTodayInSeoul, personalTiers, type FilmLog, type SceneState, type ThemeKey, type Tier } from "@/lib/scene-store";
import { createRecordDraft, hasRecordDraftChanges, type RecordDraft } from "@/lib/record-draft";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Discussion, ModalFooter } from "./ui";
import { RatingComparison } from "./rating-comparison";
import { PrecisionRating } from "./precision-rating";
import { RecordEditorSkeleton } from "./record-editor-skeleton";
import design from "./record-design.module.css";
import styles from "./moviemo.module.css";

function revealMenu(menu: HTMLDivElement | null) {
  menu?.scrollIntoView({ block: "nearest" });
}

/** Date field: a menu with quick picks, the native calendar, and "don't remember" (an empty date). */
function WatchedDate({ value, max, onChange }: { value: string; max: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!wrap.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true); };
  }, [open]);
  const yesterday = (() => { const day = new Date(`${max}T00:00:00Z`); day.setUTCDate(day.getUTCDate() - 1); return day.toISOString().slice(0, 10); })();
  const pick = (next: string) => { onChange(next); setOpen(false); };
  return <div className={design.dateField} ref={wrap}>
    <button type="button" className={design.control} aria-haspopup="menu" aria-expanded={open} aria-label={`관람일 ${value || "기억나지 않음"}`} onClick={() => setOpen(current => !current)}><span>{value || "기억나지 않음"}</span><CalendarDays size={18} aria-hidden="true" /></button>
    <input ref={picker} className={design.hiddenDate} type="date" tabIndex={-1} aria-hidden="true" value={value} max={max} onChange={event => onChange(event.target.value)} />
    {open && <div ref={revealMenu} className={design.dateMenu} role="menu">
      <button type="button" role="menuitem" data-current={value === max || undefined} onClick={() => pick(max)}>오늘</button>
      <button type="button" role="menuitem" data-current={value === yesterday || undefined} onClick={() => pick(yesterday)}>어제</button>
      <button type="button" role="menuitem" onClick={() => { setOpen(false); try { picker.current?.showPicker(); } catch { picker.current?.focus(); } }}>날짜 직접 선택</button>
      <button type="button" role="menuitem" data-current={!value || undefined} onClick={() => pick("")}>기억나지 않음</button>
    </div>}
  </div>;
}

/** Tier field: the same dropdown look as the date menu. An empty tier means "sort automatically by rating". */
function TierMenu({ value, onChange }: { value: Tier | ""; onChange: (value: Tier | "") => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!wrap.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true); };
  }, [open]);
  const pick = (next: Tier | "") => { onChange(next); setOpen(false); };
  return <div className={design.dateField} ref={wrap}>
    <button type="button" className={design.control} aria-haspopup="menu" aria-expanded={open} aria-label={`나의 티어 ${value || "자동 분류"}`} onClick={() => setOpen(current => !current)}><span>{value || "자동 분류"}</span><ChevronDown size={18} aria-hidden="true" /></button>
    {open && <div ref={revealMenu} className={design.dateMenu} data-align="end" role="menu">
      <button type="button" role="menuitemradio" aria-checked={value === ""} data-current={value === "" || undefined} onClick={() => pick("")}>별점에 따라 자동 분류</button>
      {personalTiers.map(tier => <button type="button" role="menuitemradio" aria-checked={value === tier} data-current={value === tier || undefined} key={tier} onClick={() => pick(tier)}>{tier}</button>)}
    </div>}
  </div>;
}

export type RecordEditorProps = {
  movie: Movie;
  movies: Movie[];
  personal?: boolean;
  saving?: boolean;
  saveError?: string | null;
  entry?: FilmLog;
  initialDate?: string;
  state: SceneState;
  onSave: (log: FilmLog) => void;
  onRewatch: () => void;
  onComment: (body: string, spoiler: boolean) => void;
};

type GuardedEditorProps = RecordEditorProps & { dirtyRef: RefObject<boolean> };

export function RecordEditor(props: GuardedEditorProps) {
  if (props.movie.source === "tmdb" && !props.movie.detailLoaded) {
    return <RecordEditorSkeleton />;
  }
  return <RecordForm {...props} />;
}

function RecordForm({ movie, movies, personal = false, saving = false, saveError, entry, initialDate, state, onSave, onRewatch, onComment, dirtyRef }: GuardedEditorProps) {
  const formId = useId();
  const [initialDraft] = useState(() => createRecordDraft(entry, initialDate ?? getTodayInSeoul()));
  const [draft, setDraft] = useState(initialDraft);
  const { rating, unrated, watchedOn, review, themes: themeScores, spoiler, tier } = draft;
  const hasChanges = hasRecordDraftChanges(initialDraft, draft);
  useLayoutEffect(() => {
    if (!hasChanges) return;
    dirtyRef.current = true;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => {
      dirtyRef.current = false;
      window.removeEventListener("beforeunload", warnBeforeUnload);
    };
  }, [hasChanges, dirtyRef]);

  function updateDraft(changes: Partial<RecordDraft>) {
    setDraft(current => ({ ...current, ...changes }));
  }

  function setThemeScore(theme: ThemeKey, score: number | undefined) {
    setDraft(current => {
      const scores = { ...current.themes };
      if (score === undefined) delete scores[theme];
      else scores[theme] = score;
      return { ...current, themes: scores };
    });
  }

  const [tab, setTab] = useState("record");
  const history = state.logs.filter(l => l.userId === state.userId && l.movieId === movie.id);
  const savedEntry = entry ?? getLatestLogsByMovie(history, state.userId)[0];
  const hasRating = savedEntry != null && savedEntry.rating !== null;
  return <>
    <div className={styles.tabs}><button className={tab === "record" ? styles.activeTab : ""} onClick={() => setTab("record")}>나의 기록</button>{!personal && <button className={tab === "talk" ? styles.activeTab : ""} onClick={() => setTab("talk")}>영화 이야기 <small>{state.comments.filter(c => c.scope === "public" && c.movieId === movie.id).length}</small></button>}</div>
    {tab === "record" ? <form id={formId} className={styles.recordForm} inert={saving} aria-busy={saving} onSubmit={e => { e.preventDefault(); onSave({ id: entry?.id ?? newId(), userId: state.userId, movieId: movie.id, rating: unrated ? null : rating, watchedOn, review: review.trim(), themes: themeScores, tier: tier || undefined, spoiler, createdAt: entry?.createdAt ?? new Date().toISOString() }); }}>
      <div className={design.ratingHeading}><div className={design.ratingTitle}><h3>이 영화, 어땠나요?</h3><div className={design.statusBadges} aria-label="저장된 관람 및 평가 상태">
        <span className={design.statusBadge} data-complete={history.length > 0}>{history.length > 0 ? "관람 완료" : "아직 안봄"}</span>
        <span className={design.statusBadge} data-complete={hasRating}>{hasRating ? "평가 완료" : "평가 전"}</span>
      </div></div><label className={design.later}><span>별점은 나중에</span><input type="checkbox" role="switch" checked={unrated} onChange={e => updateDraft({ unrated: e.target.checked })} /><i aria-hidden="true" /></label></div>
      <PrecisionRating value={rating ?? 0} onChange={rating => updateDraft({ rating })} unselected={rating === null || unrated} disabled={unrated} />
      <RatingComparison movies={movies} logs={state.logs} user={state.userId} movieId={movie.id} rating={unrated ? null : rating} />
      <div className={design.fields}><div className={design.field}><span className={design.fieldLabel}>관람일</span><WatchedDate value={watchedOn} max={getTodayInSeoul()} onChange={watchedOn => updateDraft({ watchedOn })} /></div><div className={design.field}><span className={design.fieldLabel}>나의 티어</span><TierMenu value={tier} onChange={tier => updateDraft({ tier })} /></div></div>
      <label className={design.field}><span className={design.fieldLabel}>기억하고 싶은 이야기</span><textarea className={design.textarea} aria-label="리뷰" value={review} onChange={e => updateDraft({ review: e.target.value })} maxLength={5000} placeholder="어떤 장면이 오래 남았나요?" rows={4} /></label>
      <label className={design.switchRow}><span>리뷰에 스포일러가 있어요</span><input type="checkbox" role="switch" checked={spoiler} onChange={e => updateDraft({ spoiler: e.target.checked })} /><i aria-hidden="true" /></label>
      <details className={design.themeDetails} open><summary>장면을 더 자세히 <small>선택</small><ChevronDown size={18} /></summary><p>음악, 화면, 이야기, 연출을 따로 평가해요.</p><div className={design.themeRows}>{themes.map(t => {
        const Icon = { ost: Music2, visual: Frame, story: AlignLeft, direction: Clapperboard }[t.key];
        const enabled = themeScores[t.key] !== undefined;
        const toggle = () => setThemeScore(t.key, enabled ? undefined : 4);
        return <div className={design.themeRow} key={t.key}><span className={design.themeName}><Icon size={18} aria-hidden="true" />{t.label}</span>{enabled
          ? <><PrecisionRating inline label={t.label + " 별점"} value={themeScores[t.key]!} onChange={value => setThemeScore(t.key, value)} /><button type="button" className={design.themeClear} aria-label={t.label + " 평가 지우기"} onClick={toggle}><X size={16} /></button></>
          : <button type="button" className={design.themeAdd} onClick={toggle}><Plus size={14} />평가 남기기</button>}</div>;
      })}</div></details>
      {history.length > 0 && <div className={design.history}><div className={styles.between}><span>이 영화와의 기록 · {history.length}회</span>{entry && <button type="button" className={styles.textButton} onClick={onRewatch}>＋ 재관람 기록 추가</button>}</div>{history.map(log => <small key={log.id}>{log.watchedOn || "관람일 미정"} · ★ {log.rating?.toFixed(1) ?? "미정"}</small>)}</div>}
      {saveError && <p role="alert">{saveError}</p>}
      <ModalFooter>
        <button form={formId} className={`${styles.blackButton} ${design.submit}`} type="submit" disabled={saving}>
          {saving ? (
            <LoadingIndicator size="small" label="저장 중…" />
          ) : (
            <><Check size={18} />{entry ? "기록 수정하기" : "나의 장면으로 저장"}</>
          )}
        </button>
      </ModalFooter>
    </form> : <Discussion comments={state.comments.filter(c => c.scope === "public" && c.movieId === movie.id)} onSubmit={onComment} />}
  </>;
}
