"use client";

import { trackFeature } from "@/lib/analytics/events";

import dynamic from "next/dynamic";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { buildFigureCards } from "@/lib/figure-cards";
import { buildEarlyRatings } from "@/lib/early-ratings";
import { TASTE_CARD_POSTER_COUNT, toTasteCardDetails, type TasteCardFilmTitle } from "@/lib/taste-card-details";
import { buildTasteInsights, MIN_RATED } from "@/lib/taste-insights";
import { getLatestLogsByMovie, type AccountId, type FilmLog } from "@/lib/scene-model";
import { findRecommendationGenres } from "@/lib/taste-recommendation";
import type { Movie } from "@/types/movie";
import { buildMonthlyPreview } from "@/lib/discovery-preview";
import type { DiscoveryHero } from "@/types/discovery";
import { Modal } from "./ui";
import { GlassFigure } from "./glass-figure";
import { SampleTasteCard, TasteHeroFrame } from "./taste-hero-frame";
import { TasteRecommendationsSkeleton } from "./taste-recommendations-layout";
import type { WatchlistControls } from "./recommendation-items";
import styles from "./taste-hero.module.css";

const loadTasteDetail = () => import("./taste-detail").then(module => ({ default: module.TasteDetail }));
const TasteDetail = lazy(loadTasteDetail);
const TasteRecommendations = dynamic(() => import("./taste-recommendations").then(module => module.TasteRecommendations), {
  loading: () => <TasteRecommendationsSkeleton />,
});

export function TasteHero({ movies, logs, user, preview, revision, loadRemainingTopFilms, loadFullArchive, archiveError, watchlist, onRecord, onOpenMovie, onOpenRecommendedMovie, onSeeRecommendations, onDiary }: {
  movies: ArchiveMovie[]; logs: FilmLog[]; user: AccountId;
  preview?: DiscoveryHero;
  revision?: number;
  loadRemainingTopFilms?: (revision: number, signal: AbortSignal) => Promise<TasteCardFilmTitle[]>;
  loadFullArchive?: () => Promise<unknown>;
  archiveError?: string | null;
  watchlist: WatchlistControls;
  onRecord: () => void; onOpenMovie: (movieId: string) => void; onDiary: (month: string) => void;
  onOpenRecommendedMovie: (movie: Movie) => void;
  /** 취향 페이지로 이동한다. */
  onSeeRecommendations: () => void;
}) {
  const [selection, setSelection] = useState<{ id?: string; index: number } | null>(null);
  const analysis = useMemo(() => preview ? null : buildTasteInsights(movies, logs, user), [preview, movies, logs, user]);
  const cards = useMemo(() => preview?.cards ?? buildFigureCards(analysis?.insights ?? []), [preview, analysis]);
  // 실제로 열 수 있는 카드가 생긴 경우에만 상세 화면을 미리 준비한다.
  const hasCards = cards.length > 0;
  useEffect(() => {
    if (hasCards) void loadTasteDetail().catch(() => undefined);
  }, [hasCards]);
  const details = useMemo(
    () => preview?.insights ?? (analysis ? toTasteCardDetails(analysis.insights) : undefined),
    [preview, analysis],
  );
  const recommendationGenres = useMemo(() => findRecommendationGenres(details), [details]);
  const [isRecommendationOpen, setIsRecommendationOpen] = useState(false);
  const latestLogs = useMemo(() => getLatestLogsByMovie(logs, user), [logs, user]);
  const selectedIndex = selection?.id && details
    ? details.findIndex(insight => insight.id === selection.id)
    : Math.min(selection?.index ?? -1, (details ?? cards).length - 1);
  const loadRemainingFilms = useCallback(async (signal: AbortSignal) => {
    if (analysis) {
      const best = analysis.insights.find(insight => insight.id === "best");
      return best?.films.slice(TASTE_CARD_POSTER_COUNT).map(({ movie }) => ({ id: movie.id, title: movie.title })) ?? [];
    }
    if (!loadRemainingTopFilms || revision === undefined) throw new Error("영화 목록을 불러올 수 없어요.");
    return loadRemainingTopFilms(revision, signal);
  }, [analysis, loadRemainingTopFilms, revision]);
  const ratedCount = preview?.ratedCount ?? analysis?.ratedCount ?? 0;
  const hero = useRef<HTMLElement>(null);
  const openedFrom = useRef<HTMLButtonElement | null>(null);
  const { monthlyCount, monthPosters } = useMemo(
    () => preview ?? buildMonthlyPreview(movies, logs, user),
    [preview, movies, logs, user],
  );
  function openCard(index: number) {
    trackFeature("taste_card_selected");
    openedFrom.current = hero.current?.querySelector<HTMLButtonElement>(`[data-taste-card="${index}"]`) ?? null;
    setSelection({ id: details?.[index]?.id, index });
    if (preview && !details) void loadFullArchive?.();
  }
  function closeDetail() {
    setSelection(null);
  }
  function openRecommendations() {
    setIsRecommendationOpen(true);
    if (preview) void loadFullArchive?.();
  }
  useLayoutEffect(() => {
    const opener = openedFrom.current;
    if (selection || !opener) return;
    openedFrom.current = null;
    if (document.querySelector("dialog[open]")) return;
    const target = opener.isConnected ? opener : hero.current?.querySelector<HTMLButtonElement>("[data-taste-deck-close]");
    target?.focus({ preventScroll: true });
  }, [selection]);
  // A refresh can remove the selected insight when another device changes the ratings.
  if (selection && selectedIndex < 0) setSelection(null);
  const remaining = Math.max(0, MIN_RATED - ratedCount);
  // 기록은 있지만 카드가 아직 없으면, 예시 대신 본인 기록을 보여준다.
  const ratedFilms = preview?.ratedFilms ?? [];
  const earlyRatings = !preview && !cards.length ? buildEarlyRatings(movies, latestLogs) : ratedFilms;
  const nextStep = remaining > 0 ? `영화 ${remaining}편만 더 평가하면 내 취향을 분석해요.` : "더 많은 영화에 별점을 남기면 취향을 발견할 수 있어요.";
  const speech = earlyRatings.length && !cards.length
    ? { label: "내 기록 보기", text: remaining > 0 ? `${remaining}편만 더 알려주면 취향을 읽어볼게요` : "조금 더 알려주면 취향을 읽어볼게요", action: "눌러서 내 기록 보기" }
    : undefined;

  return <TasteHeroFrame
    heroRef={hero}
    cardCount={cards.length}
    ratedCount={ratedCount}
    monthlyCount={monthlyCount}
    monthPosters={monthPosters}
    onRecord={onRecord}
    onDiary={onDiary}
  >
    <GlassFigure key={user} userId={user}
      cards={cards} onCardClick={openCard} speech={speech} isSessionChecking={false}
      canRecommend={recommendationGenres.length > 0} onOpenRecommendations={openRecommendations} preview={cards.length === 0 && (earlyRatings.length
        ? <article className={styles.sampleCard} aria-label="내 기록">
          <p className={styles.sampleLabel}>내 기록</p>
          <h2>지금까지<br />{ratedCount}편을 평가했어요</h2>
          <ul className={styles.ratedFilms}>
            {earlyRatings.map(film => <li key={film.id}><span>{film.title}<small>{film.genres.join(" · ")}</small></span><b>★ {film.rating.toFixed(1)}</b></li>)}
          </ul>
          <p className={styles.sampleHint}>{nextStep}</p>
          <button type="button" className={styles.primary} onClick={onRecord}>영화에 별점 남기기<ArrowRight size={16} /></button>
        </article>
        : <SampleTasteCard hint={ratedCount ? nextStep : undefined} onRecord={onRecord} />)
    } />
    {isRecommendationOpen && <Modal title="오늘은 이 영화 어때요?" onClose={() => setIsRecommendationOpen(false)}>
      <TasteRecommendations
        movies={movies}
        logs={latestLogs}
        isArchiveReady={!preview}
        archiveError={archiveError}
        onLoadArchive={loadFullArchive}
        watchlist={watchlist}
        onSeeAll={onSeeRecommendations}
        onOpenMovie={movie => {
          setIsRecommendationOpen(false);
          onOpenRecommendedMovie(movie);
        }}
      />
    </Modal>}
    {selectedIndex >= 0 && (
      <Suspense fallback={
        <Modal title="취향 카드" onClose={closeDetail}>
          <LoadingIndicator label="카드를 불러오고 있어요" />
        </Modal>
      }>
        <TasteDetail
          revision={revision}
          insights={details}
          cards={cards}
          index={selectedIndex}
          archiveError={archiveError}
          onRetry={() => void loadFullArchive?.()}
          onChange={index => setSelection({ id: details?.[index]?.id, index })}
          onClose={closeDetail}
          onOpenMovie={onOpenMovie}
          onLoadRemainingFilms={loadRemainingFilms}
        />
      </Suspense>
    )}
  </TasteHeroFrame>;
}
