"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { Clapperboard, AlignLeft, CalendarDays, Check, ChevronDown, Frame, Music2, Plus, Trash2, X } from "lucide-react";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import { getLatestLogsByMovie, newId, themes, getTodayInSeoul, personalTiers, type FilmLog, type SceneState, type ThemeKey, type Tier } from "@/lib/scene-store";
import { createRecordDraft, hasRecordDraftChanges, mergeRecordDraft, type RecordConflict, type RecordDraft } from "@/lib/record-draft";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Discussion } from "./discussion";
import { ModalFooter } from "./ui";
import { RatingComparison } from "./rating-comparison";
import { PrecisionRating } from "./precision-rating";
import { RecordHint } from "./record-guide";
import { RecordEditorSkeleton } from "./record-editor-skeleton";
import design from "./record-design.module.css";
import styles from "./moviemo.module.css";

function revealMenu(menu: HTMLDivElement | null) {
  menu?.scrollIntoView({ block: "nearest" });
}

/** Date field: a menu with quick picks, the native calendar, and "don't remember" (an empty date). */
function WatchedDate({ value, max, onChange }: { value: string; max: string; onChange: (value: string) => void }) {
  const { t } = useI18n();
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
    <button type="button" className={design.control} aria-haspopup="menu" aria-expanded={open} aria-label={t("관람일 {date}", { date: value || t("기억나지 않음") })} onClick={() => setOpen(current => !current)}><span>{value || t("기억나지 않음")}</span><CalendarDays size={18} aria-hidden="true" /></button>
    <input ref={picker} className={design.hiddenDate} type="date" tabIndex={-1} aria-hidden="true" value={value} max={max} onChange={event => onChange(event.target.value)} />
    {open && <div ref={revealMenu} className={design.dateMenu} role="menu">
      <button type="button" role="menuitem" data-current={value === max || undefined} onClick={() => pick(max)}>{t("오늘")}</button>
      <button type="button" role="menuitem" data-current={value === yesterday || undefined} onClick={() => pick(yesterday)}>{t("어제")}</button>
      <button type="button" role="menuitem" onClick={() => { setOpen(false); try { picker.current?.showPicker(); } catch { picker.current?.focus(); } }}>{t("날짜 직접 선택")}</button>
      <button type="button" role="menuitem" data-current={!value || undefined} onClick={() => pick("")}>{t("기억나지 않음")}</button>
    </div>}
  </div>;
}

/** Tier field: the same dropdown look as the date menu. An empty tier means "sort automatically by rating". */
function TierMenu({ value, onChange }: { value: Tier | ""; onChange: (value: Tier | "") => void }) {
  const { t } = useI18n();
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
    <button type="button" className={design.control} aria-haspopup="menu" aria-expanded={open} aria-label={t("나의 티어 {tier}", { tier: value || t("자동 분류") })} onClick={() => setOpen(current => !current)}><span>{value || t("자동 분류")}</span><ChevronDown size={18} aria-hidden="true" /></button>
    {open && <div ref={revealMenu} className={design.dateMenu} data-align="end" role="menu">
      <button type="button" role="menuitemradio" aria-checked={value === ""} data-current={value === "" || undefined} onClick={() => pick("")}>{t("별점에 따라 자동 분류")}</button>
      {personalTiers.map(tier => <button type="button" role="menuitemradio" aria-checked={value === tier} data-current={value === tier || undefined} key={tier} onClick={() => pick(tier)}>{tier}</button>)}
    </div>}
  </div>;
}

export type RecordEditorProps = {
  movie: Movie;
  movies: Movie[];
  watchedRatings?: ReadonlyMap<string, number | null>;
  personal?: boolean;
  saving?: boolean;
  saveError?: string | null;
  onRefreshArchive?: () => Promise<SceneState | null>;
  entry?: FilmLog;
  initialDate?: string;
  state: SceneState;
  onDismissGuide?: () => void;
  onSave: (log: FilmLog) => void;
  onRewatch: () => void;
  onComment: (body: string, spoiler: boolean) => void;
};

type GuardedEditorProps = RecordEditorProps & {
  dirtyRef: RefObject<boolean>;
  onRequestDelete?: (entry: FilmLog) => void;
};

export function RecordEditor(props: GuardedEditorProps) {
  if (props.movie.source === "tmdb" && !props.movie.detailLoaded) {
    return <RecordEditorSkeleton />;
  }
  return <RecordForm {...props} />;
}

type RecordRefresh = { status: "deleted" } | { status: "updated"; conflicts: RecordConflict[] };

function RecordRefreshNotice({ refresh }: { refresh: RecordRefresh }) {
  const { t } = useI18n();
  if (refresh.status === "deleted") {
    return <p role="status">{t("다른 곳에서 이 기록을 삭제했어요. 작성 중인 내용은 새 관람 기록으로 저장할 수 있어요.")}</p>;
  }
  if (!refresh.conflicts.length) {
    return <p role="status">{t("최신 기록을 불러왔어요. 작성 중인 내용은 그대로 두었어요. 확인 후 저장해 주세요.")}</p>;
  }
  return (
    <div className={design.conflict} role="status">
      <strong>{t("양쪽에서 수정한 항목이 있어요")}</strong>
      <p>{t("아래 최신 값과 비교해 주세요. 저장하면 편집창에 입력한 내용으로 변경돼요.")}</p>
      <dl>
        {refresh.conflicts.map(({ label, latestValue }) => (
          <div key={label}><dt>{t("최신 {label}", { label: t(label) })}</dt><dd>{latestValue}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function RecordForm({
  movie, movies, watchedRatings, personal = false, saving = false, saveError, entry: originalEntry,
  initialDate, state, onSave, onRequestDelete, onDismissGuide, onRefreshArchive, onRewatch, onComment, dirtyRef,
}: GuardedEditorProps) {
  const { t } = useI18n();
  const formId = useId();
  const ratingStars = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const [entry, setEntry] = useState(originalEntry);
  const [initialDraft, setInitialDraft] = useState(() => createRecordDraft(entry, initialDate ?? getTodayInSeoul()));
  const [draft, setDraft] = useState(initialDraft);
  const [isAdjustingRating, setAdjustingRating] = useState(false);
  const [refresh, setRefresh] = useState<RecordRefresh | null>(null);
  const saveNoticeRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // 저장 버튼은 화면 하단에 고정되므로 충돌 안내가 화면 밖에 있을 수 있다.
    saveNoticeRef.current?.scrollIntoView({ block: "nearest" });
  }, [saveError, refresh]);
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    onDismissGuide?.();
    if (onRefreshArchive) {
      const latest = await onRefreshArchive();
      if (!latest || latest.userId !== state.userId) return;
      // 재관람 기록은 영화가 같아도 회차별로 구분한다.
      const latestEntry = latest.logs.find(log => log.id === entry?.id && log.movieId === movie.id);
      if (entry && !latestEntry) {
        setEntry(undefined);
        setInitialDraft(createRecordDraft(undefined, initialDate ?? getTodayInSeoul()));
        setRefresh({ status: "deleted" });
      } else if (latestEntry) {
        const latestDraft = createRecordDraft(latestEntry, latestEntry.watchedOn);
        const { merged, conflicts } = mergeRecordDraft(initialDraft, draft, latestDraft, t);
        setEntry(latestEntry);
        setInitialDraft(latestDraft);
        setDraft(merged);
        setRefresh({ status: "updated", conflicts });
      } else {
        setRefresh({ status: "updated", conflicts: [] });
      }
      return;
    }
    onSave({
      id: entry?.id ?? newId(),
      userId: state.userId,
      movieId: movie.id,
      rating: unrated ? null : rating,
      watchedOn,
      review: review.trim(),
      themes: themeScores,
      tier: tier || undefined,
      spoiler,
      createdAt: entry?.createdAt ?? new Date().toISOString(),
    });
  }

  function submitLabel() {
    if (onRefreshArchive) return t("최신 기록 불러오기");
    if (refresh?.status === "deleted") return t("새 기록으로 저장");
    if (refresh?.conflicts.length) return t("작성한 내용으로 수정하기");
    return entry ? t("기록 수정하기") : t("나의 장면으로 저장");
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
  const showGuide = onDismissGuide && !saving && !saveError && !refresh && !onRefreshArchive;
  const needsRating = rating === null && !unrated;
  const hasRating = savedEntry != null && savedEntry.rating !== null;
  return <>
    <div className={styles.tabs}><button className={tab === "record" ? styles.activeTab : ""} onClick={() => setTab("record")}>{t("나의 기록")}</button>{!personal && <button className={tab === "talk" ? styles.activeTab : ""} onClick={() => setTab("talk")}>{t("영화 이야기")} <small>{state.comments.filter(c => c.scope === "public" && c.movieId === movie.id).length}</small></button>}</div>
    {tab === "record" ? <form id={formId} className={styles.recordForm} inert={saving} aria-busy={saving} onSubmit={handleSubmit}>
      <div className={design.ratingHeading}><div className={design.ratingTitle}><h3>{t("이 영화, 어땠나요?")}</h3><div className={design.statusBadges} aria-label={t("저장된 관람 및 평가 상태")}>
        <span className={design.statusBadge} data-complete={history.length > 0}>{history.length > 0 ? t("관람 완료") : t("아직 안봄")}</span>
        <span className={design.statusBadge} data-complete={hasRating}>{hasRating ? t("평가 완료") : t("평가 전")}</span>
      </div></div><label className={design.later}><span>{t("별점은 나중에")}</span><input type="checkbox" role="switch" checked={unrated} onChange={e => updateDraft({ unrated: e.target.checked })} /><i aria-hidden="true" /></label></div>
      <PrecisionRating
        starsRef={ratingStars}
        value={rating ?? 0}
        onChange={rating => updateDraft({ rating })}
        onAdjustingChange={setAdjustingRating}
        unselected={rating === null || unrated}
        disabled={unrated}
      />
      <RatingComparison
        movies={movies}
        logs={state.logs}
        watchedRatings={watchedRatings}
        user={state.userId}
        movieId={movie.id}
        rating={unrated ? null : rating}
        isAdjusting={isAdjustingRating}
      />
      <div className={design.fields}><div className={design.field}><span className={design.fieldLabel}>{t("관람일")}</span><WatchedDate value={watchedOn} max={getTodayInSeoul()} onChange={watchedOn => updateDraft({ watchedOn })} /></div><div className={design.field}><span className={design.fieldLabel}>{t("나의 티어")}</span><TierMenu value={tier} onChange={tier => updateDraft({ tier })} /></div></div>
      <label className={design.field}><span className={design.fieldLabel}>{t("기억하고 싶은 이야기")}</span><textarea className={design.textarea} aria-label={t("리뷰")} value={review} onChange={e => updateDraft({ review: e.target.value })} maxLength={5000} placeholder={t("어떤 장면이 오래 남았나요?")} rows={4} /></label>
      <label className={design.switchRow}><span>{t("리뷰에 스포일러가 있어요")}</span><input type="checkbox" role="switch" checked={spoiler} onChange={e => updateDraft({ spoiler: e.target.checked })} /><i aria-hidden="true" /></label>
      <details className={design.themeDetails} open><summary>{t("장면을 더 자세히")} <small>{t("선택")}</small><ChevronDown size={18} /></summary><p>{t("음악, 화면, 이야기, 연출을 따로 평가해요.")}</p><div className={design.themeRows}>{themes.map(theme => {
        const Icon = { ost: Music2, visual: Frame, story: AlignLeft, direction: Clapperboard }[theme.key];
        const enabled = themeScores[theme.key] !== undefined;
        const toggle = () => setThemeScore(theme.key, enabled ? undefined : 4);
        return <div className={design.themeRow} key={theme.key}><span className={design.themeName}><Icon size={18} aria-hidden="true" />{t(theme.label)}</span>{enabled
          ? <><PrecisionRating inline label={t("{theme} 별점", { theme: t(theme.label) })} value={themeScores[theme.key]!} onChange={value => setThemeScore(theme.key, value)} /><button type="button" className={design.themeClear} aria-label={t("{theme} 평가 지우기", { theme: t(theme.label) })} onClick={toggle}><X size={16} /></button></>
          : <button type="button" className={design.themeAdd} onClick={toggle}><Plus size={14} />{t("평가 남기기")}</button>}</div>;
      })}</div></details>
      {history.length > 0 && <div className={design.history}><div className={styles.between}><span>{t("이 영화와의 기록 · {count}회", { count: history.length })}</span>{entry && <button type="button" className={styles.textButton} onClick={onRewatch}>{t("＋ 재관람 기록 추가")}</button>}</div>{history.map(log => <small key={log.id}>{log.watchedOn || t("관람일 미정")} · ★ {log.rating?.toFixed(1) ?? t("미정")}</small>)}</div>}
      {(saveError || refresh) && (
        <div ref={saveNoticeRef} className={design.saveNotice}>
          {saveError && <p role="alert">{saveError}</p>}
          {!onRefreshArchive && refresh && <RecordRefreshNotice refresh={refresh} />}
        </div>
      )}
      <ModalFooter>
        <div className={design.actions}>
          {entry && onRequestDelete && !onRefreshArchive && (
            <button type="button" className={design.deleteRecord} disabled={saving}
              onClick={() => onRequestDelete(entry)}>
              <Trash2 size={17} aria-hidden="true" />
              {t("관람 기록 삭제")}
            </button>
          )}
          <button ref={saveButton} form={formId} className={`${styles.blackButton} ${design.submit}`} type="submit" disabled={saving}>
            {saving ? (
              <LoadingIndicator size="small" label={onRefreshArchive ? t("불러오는 중…") : t("저장 중…")} />
            ) : (
              <><Check size={18} />{submitLabel()}</>
            )}
          </button>
        </div>
        {showGuide && (
          <RecordHint
            step={needsRating ? "rate" : "save"}
            target={needsRating ? ratingStars : saveButton}
            rating={unrated ? null : rating}
            onDismiss={onDismissGuide}
          />
        )}
      </ModalFooter>
    </form> : <Discussion comments={state.comments.filter(c => c.scope === "public" && c.movieId === movie.id)} onSubmit={onComment} />}
  </>;
}
