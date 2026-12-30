"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import type { FigureCard } from "@/lib/figure-cards";
import { TASTE_CARD_POSTER_COUNT, type TasteCardDetail, type TasteCardFilmTitle } from "@/lib/taste-card-details";
import skeleton from "@/components/ui/content-skeleton.module.css";
import styles from "./taste-detail.module.css";

const percent = (value: number) => `${Math.max(0, Math.min(5, value)) / 5 * 100}%`;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type LoadRemainingFilms = (signal: AbortSignal) => Promise<TasteCardFilmTitle[]>;

/** 카드 내용만 이동하고 바깥 프레임과 화살표는 같은 자리를 유지한다. */
export function TasteDetail({ cards, insights, revision, index, origin, archiveError, onRetry, onChange, onClose, onOpenMovie, onLoadRemainingFilms }: {
  cards: FigureCard[];
  origin?: DOMRect;
  insights?: TasteCardDetail[];
  archiveError?: string | null;
  onRetry: () => void;
  revision?: number;
  index: number;
  onChange: (index: number) => void;
  onClose: () => void;
  onOpenMovie: (movieId: string) => void;
  onLoadRemainingFilms: LoadRemainingFilms;
}) {
  const { t } = useI18n();
  const panel = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [slide, setSlide] = useState<"next" | "previous">();
  const count = (insights ?? cards).length;
  const active = insights?.[index];
  const preview = cards[index];

  // 처음 탭한 카드에서만 확대한다. 하단 화살표와 페이지 전환은 같은 자리를 유지한다.
  useLayoutEffect(() => {
    const element = sheet.current;
    if (!element || !origin?.width || reducedMotion()) return;
    const bounds = element.getBoundingClientRect();
    const offsetX = origin.left + origin.width / 2 - (bounds.left + bounds.width / 2);
    const offsetY = origin.top + origin.height / 2 - (bounds.top + bounds.height / 2);
    const scale = Math.min(.86, origin.width / bounds.width);
    const entrance = element.animate([
      { transform: `translate(${offsetX}px, ${offsetY}px) scale(${scale})`, opacity: .35 },
      { transform: "none", opacity: 1 },
    ], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
    return () => entrance.cancel();
  }, [origin]);

  // Keep the title list when paging between cards in the same archive revision.
  const remainingFilmsCache = useRef<{ loader: LoadRemainingFilms; films: TasteCardFilmTitle[] } | null>(null);
  const loadRemainingFilms = useCallback<LoadRemainingFilms>(async signal => {
    const cached = remainingFilmsCache.current;
    if (cached?.loader === onLoadRemainingFilms) return cached.films;
    const films = await onLoadRemainingFilms(signal);
    if (!signal.aborted) remainingFilmsCache.current = { loader: onLoadRemainingFilms, films };
    return films;
  }, [onLoadRemainingFilms]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const element = panel.current;
    if (!element || reducedMotion()) { onClose(); return; }
    const current = getComputedStyle(element);
    const transform = current.transform;
    element.animate([
      { transform, opacity: current.opacity },
      { transform: `${transform} translateY(8px) scale(.98)`, opacity: 0 },
    ], { duration: 150, easing: "ease-in", fill: "forwards" }).onfinish = onClose;
  }, [onClose]);

  function openMovieRecord(movieId: string) {
    if (closing.current) return;
    closing.current = true;
    onClose();
    onOpenMovie(movieId);
  }

  const step = useCallback((direction: -1 | 1) => {
    if (closing.current || count < 2) return;
    setSlide(direction === 1 ? "next" : "previous");
    onChange((index + direction + count) % count);
  }, [index, count, onChange]);

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => {
    // Capture phase + stopPropagation keeps Esc/arrows from also reaching the figure underneath.
    const onKey = (event: KeyboardEvent) => {
      if (!["Escape", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.stopPropagation();
      if (event.key === "Escape") close(); else step(event.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [close, step]);

  if (!active && !preview) return null;
  return createPortal(<>
    <div className={styles.veil} onClick={close} />
    <button ref={closeButton} className={styles.close} onClick={close} aria-label={t("닫기")}><X size={20} /></button>
    <div ref={panel} className={styles.detail} role="dialog" aria-modal="true" aria-label={active?.label ?? preview.label}>
      <div ref={sheet} className={styles.sheet}
        onTouchStart={event => {
          const touch = event.touches[0];
          touchStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchCancel={() => { touchStart.current = null; }}
        onTouchEnd={event => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start) return;
          const touch = event.changedTouches[0];
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
        }}>
        <div key={index} className={styles.page} data-slide={slide}>
          {insights && active ? (
            <InsightCard key={`${revision ?? "archive"}:${active.id}`} insight={active} insights={insights}
              onLoadRemainingFilms={loadRemainingFilms} onOpenMovie={openMovieRecord} />
          ) : (
            <PendingInsightCard card={preview} error={archiveError} onRetry={onRetry} />
          )}
        </div>
      </div>
      <div className={styles.nav}>
        <button onClick={() => step(-1)} aria-label={t("이전 카드")}><ArrowLeft size={20} /></button>
        <span aria-live="polite" aria-atomic="true">{index + 1} / {count}</span>
        <button onClick={() => step(1)} aria-label={t("다음 카드")}><ArrowRight size={20} /></button>
      </div>
    </div>
  </>, document.body);
}

function PendingInsightCard({ card, error, onRetry }: {
  card: FigureCard;
  error?: string | null;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  // Older previews contain only the visible card text, without an insight ID.
  const isRanking = card.label === t("나의 장르 순위");
  const isHighestRating = card.label === t("가장 높게 준 영화");
  const posterCount = isHighestRating ? Math.min(card.lines.length, TASTE_CARD_POSTER_COUNT) : TASTE_CARD_POSTER_COUNT;
  return (
    <article className={`${styles.card} ${styles.pending}`}>
      <header className={styles.hero}>
        <div className={styles.kicker}>{card.label}</div>
        <div className={styles.number} aria-hidden="true">
          <b className={skeleton.block} />
          <span className={skeleton.block} />
        </div>
      </header>
      {error ? (
        <div className={`${styles.body} ${styles.remainingFilms}`}>
          <p role="alert">{error}</p>
          <button type="button" onClick={onRetry}>{t("다시 불러오기")}</button>
        </div>
      ) : (
        <div className={styles.body} role="status" aria-busy="true" aria-label={t("카드의 영화 기록을 불러오고 있어요")}>
          <div className={styles.summary}><div className={skeleton.block} /></div>
          <div className={styles.metrics} aria-hidden="true">
            {isRanking ? <div className={`${styles.pendingToggle} ${skeleton.block}`} /> : !isHighestRating && (
              <div className={styles.compare}>
                <div className={`${styles.track} ${skeleton.block}`} />
                <div className={styles.compareCaption}>
                  <span className={skeleton.block} />
                  <span className={skeleton.block} />
                </div>
              </div>
            )}
          </div>
          {isRanking ? (
            <ol className={styles.ranking} aria-hidden="true">
              {card.lines.map(line => <li key={line}>{line}<span className={skeleton.block} /></li>)}
            </ol>
          ) : (
            <div className={styles.more} aria-hidden="true">
              {Array.from({ length: posterCount }, (_, index) => (
                <div key={index}>
                  <div className={`${styles.pendingPoster} ${skeleton.block}`} />
                  <small>
                    <span className={skeleton.block} />
                    {!isHighestRating && <b className={skeleton.block} />}
                  </small>
                </div>
              ))}
            </div>
          )}
          {!isRanking && !isHighestRating && card.lines.length > 1 && (
            <dl className={styles.stats} aria-hidden="true">
              {card.lines.slice(1).map(line => (
                <div key={line}>
                  <dt className={skeleton.block} />
                  <dd className={skeleton.block} />
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </article>
  );
}

type RankMode = "liked" | "watched";
const rankHeadings = {
  liked: defineMessage("별점으로 본 내 장르 순위"),
  watched: defineMessage("시청 편수로 본 내 장르 순위"),
};

function InsightCard({ insight, insights, onOpenMovie, onLoadRemainingFilms }: {
  insight: TasteCardDetail;
  insights: TasteCardDetail[];
  onOpenMovie: (movieId: string) => void;
  onLoadRemainingFilms: LoadRemainingFilms;
}) {
  const { t } = useI18n();
  const [rankMode, setRankMode] = useState<RankMode>("liked");
  const [showRemainingFilms, setShowRemainingFilms] = useState(false);
  const ranking = insight.rank;
  const isHighestRating = insight.id === "best";
  const remainingFilmCount = isHighestRating ? insight.totalFilmCount - insight.films.length : 0;
  const lead = insight.films[0];
  const headerName = ranking ? t(ranking[rankMode][0]?.name ?? insight.name) : insight.name;
  const heading = ranking ? t(rankHeadings[rankMode]) : insight.sentence;

  return <article className={styles.card} style={{ "--hue": insight.hue } as CSSProperties}>
    <header className={styles.hero}>
      {!ranking && lead && !lead.poster.includes("placeholder") && <Image src={lead.poster} fill sizes="400px" alt="" />}
      <div className={styles.kicker}>{insight.label}</div>
      <div className={styles.number}><b>{insight.big}</b><span title={headerName}>{headerName}</span></div>
    </header>
    <div className={styles.body}>
      <div className={styles.summary}>
        <h2>{heading}</h2>
        {/* Only text shares this grid cell so each summary has room at the current font size and width. */}
        {insights.flatMap(card => card.rank ? Object.values(rankHeadings).map(heading => t(heading)) : [card.sentence])
          .filter(sentence => sentence !== heading)
          .map((sentence, index) => <span key={index} aria-hidden="true">{sentence}</span>)}
      </div>
      <div className={styles.metrics}>
        {ranking
          ? <div className={styles.toggle} role="group" aria-label={t("순위 기준")}>
              <span className={styles.thumb} style={{ transform: `translateX(${rankMode === "liked" ? 0 : 100}%)` }} />
              <button aria-pressed={rankMode === "liked"} onClick={() => setRankMode("liked")}>{t("좋아한 순")}</button>
              <button aria-pressed={rankMode === "watched"} onClick={() => setRankMode("watched")}>{t("많이 본 순")}</button>
            </div>
          : <RatingChart insight={insight} />}
      </div>
      {ranking ? <>
        <ol className={styles.ranking}>
          {ranking[rankMode].map((row, index) => <li key={row.name}>
            <span className={styles.rankNo}>{t("{rank}위", { rank: index + 1 })}</span>
            <span>{t(row.name)}</span>
            <span className={styles.rankValue}>
              <b>{rankMode === "liked" ? `★ ${row.average.toFixed(1)}` : t("{count}편", { count: row.count })}</b>
              {" "}{rankMode === "liked" ? t("{count}편", { count: row.count }) : `★ ${row.average.toFixed(1)}`}
            </span>
          </li>)}
        </ol>
        <p className={styles.foot}>
          {ranking.criteria[rankMode]}
          {" "}{ranking.foot}
        </p>
      </> : <>
        <div className={styles.more}>
          {insight.films.map((movie) => <button key={movie.id}
            onClick={() => onOpenMovie(movie.id)} aria-label={isHighestRating ? t("{title} 기록 열기", { title: movie.title }) : t("{title} {rating}점 기록 열기", { title: movie.title, rating: movie.rating?.toFixed(1) ?? "—" })}>
            <Image src={movie.poster} width={120} height={180} sizes="120px" alt="" />
            <small><span>{movie.title}</span>{!isHighestRating && <b>★{movie.rating?.toFixed(1)}</b>}</small>
          </button>)}
        </div>
        {remainingFilmCount > 0 && <div className={styles.remainingFilms}>
          <button type="button" aria-expanded={showRemainingFilms} onClick={() => setShowRemainingFilms(!showRemainingFilms)}>
            {showRemainingFilms ? t("접기") : t("나머지 {count}편 보기", { count: remainingFilmCount })}
          </button>
          {showRemainingFilms && (
            <RemainingFilmTitles count={remainingFilmCount} loadFilms={onLoadRemainingFilms} onOpenMovie={onOpenMovie} />
          )}
        </div>}
        {insight.stats.length > 0 && <dl className={styles.stats}>
          {insight.stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
      </>}
    </div>
  </article>;
}

type RemainingFilmsResult =
  | { loader: LoadRemainingFilms; films: TasteCardFilmTitle[] }
  | { loader: LoadRemainingFilms; message: string };

function RemainingFilmTitles({ count, loadFilms, onOpenMovie }: {
  count: number;
  loadFilms: LoadRemainingFilms;
  onOpenMovie: (movieId: string) => void;
}) {
  const { t } = useI18n();
  const [result, setResult] = useState<RemainingFilmsResult>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    loadFilms(controller.signal)
      .then(films => {
        if (!controller.signal.aborted) setResult({ loader: loadFilms, films });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : t("영화 목록을 불러오지 못했어요.");
        setResult({ loader: loadFilms, message });
      });
    return () => controller.abort();
  }, [loadFilms, attempt, t]);

  function retry() {
    setResult(undefined);
    setAttempt(previous => previous + 1);
  }

  if (result?.loader !== loadFilms) {
    return (
      <div role="status" aria-label={t("영화 목록을 불러오는 중")} aria-busy="true">
        <ul aria-hidden="true">
          {Array.from({ length: Math.min(count, 8) }, (_, index) => (
            <li key={index} className={styles.pendingFilmTitle}>
              <span className={skeleton.block} />
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if ("message" in result) return <>
    <p role="alert">{result.message}</p>
    <button type="button" onClick={retry}>{t("다시 불러오기")}</button>
  </>;
  return <ul>{result.films.map(movie => <li key={movie.id}>
    <button type="button" onClick={() => onOpenMovie(movie.id)} aria-label={t("{title} 기록 열기", { title: movie.title })}>{movie.title}</button>
  </li>)}</ul>;
}

function RatingChart({ insight }: { insight: TasteCardDetail }) {
  if (insight.bars) return <div className={styles.mini}>
    {insight.bars.map(bar => <div key={bar.label}>
      <span>{bar.label}</span><i style={{ "--w": percent(bar.average) } as CSSProperties} /><b>{bar.average.toFixed(1)}</b>
    </div>)}
  </div>;

  const comparison = insight.compare;
  if (!comparison) return null;
  return <div className={styles.compare}>
    <div className={styles.track}>
      <span className={styles.fillBar} style={{ "--w": percent(comparison.value) } as CSSProperties} />
      <span className={styles.mark} style={{ "--x": percent(comparison.base) } as CSSProperties} />
    </div>
    <div className={styles.compareCaption}>
      <span>{comparison.baseLabel} <b>{comparison.base.toFixed(1)}</b></span>
      <span>{comparison.valueLabel} <b>{comparison.value.toFixed(1)}</b></span>
    </div>
  </div>;
}
