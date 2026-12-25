"use client";

import { trackFeature } from "@/lib/analytics/events";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { buildFigureCards } from "@/lib/figure-cards";
import { buildEarlyRatings } from "@/lib/early-ratings";
import { TASTE_CARD_POSTER_COUNT, toTasteCardDetails, type TasteCardFilmTitle } from "@/lib/taste-card-details";
import { buildTasteInsights, MIN_RATED } from "@/lib/taste-insights";
import { getLatestLogsByMovie, getTodayInSeoul, type AccountId, type FilmLog } from "@/lib/scene-model";
import { findRecommendationGenres } from "@/lib/taste-recommendation";
import type { Movie } from "@/types/movie";
import { buildMonthlyPreview } from "@/lib/discovery-preview";
import type { DiscoveryHero } from "@/types/discovery";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { Modal } from "./ui";
import { GlassFigure } from "./glass-figure";
import { TasteDetail } from "./taste-detail";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import type { WatchlistControls } from "./recommendation-items";
import styles from "./taste-hero.module.css";

const TasteRecommendations = dynamic(() => import("./taste-recommendations").then(module => module.TasteRecommendations), {
  loading: () => <LoadingIndicator label="추천 영화를 불러오는 중" />,
});

export function TasteHero({ movies, logs, user, isGuest, isSessionChecking, preview, revision, loadRemainingTopFilms, loadFullArchive, archiveError, watchlist, onRecord, onOpenMovie, onOpenRecommendedMovie, onSeeRecommendations, onDiary }: {
  movies: ArchiveMovie[]; logs: FilmLog[]; user: AccountId; isGuest: boolean;
  isSessionChecking: boolean;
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
  const month = getTodayInSeoul().slice(0, 7);
  const [selection, setSelection] = useState<{ id?: string; index: number } | null>(null);
  const analysis = useMemo(() => preview ? null : buildTasteInsights(movies, logs, user), [preview, movies, logs, user]);
  const cards = useMemo(() => preview?.cards ?? buildFigureCards(analysis?.insights ?? []), [preview, analysis]);
  const details = useMemo(
    () => preview?.insights ?? (analysis ? toTasteCardDetails(analysis.insights) : undefined),
    [preview, analysis],
  );
  const recommendationGenres = useMemo(() => isGuest ? [] : findRecommendationGenres(details), [isGuest, details]);
  const [isRecommendationOpen, setIsRecommendationOpen] = useState(false);
  const latestLogs = useMemo(() => getLatestLogsByMovie(logs, user), [logs, user]);
  const selectedIndex = selection?.id
    ? details?.findIndex(insight => insight.id === selection.id) ?? -1
    : Math.min(selection?.index ?? -1, (details?.length ?? 0) - 1);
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
  if (selection && details && selectedIndex < 0) setSelection(null);
  const remaining = Math.max(0, MIN_RATED - ratedCount);
  // 기록은 있지만 카드가 아직 없으면, 예시 대신 본인 기록을 보여준다.
  const ratedFilms = cards.length || isGuest ? [] : preview ? preview.ratedFilms ?? [] : buildEarlyRatings(movies, getLatestLogsByMovie(logs, user));
  const nextStep = remaining > 0 ? `영화 ${remaining}편만 더 평가하면 내 취향을 분석해요.` : "더 많은 영화에 별점을 남기면 취향을 발견할 수 있어요.";
  const speech = ratedFilms.length
    ? { label: "내 기록 보기", text: remaining > 0 ? `${remaining}편만 더 알려주면 취향을 읽어볼게요` : "조금 더 알려주면 취향을 읽어볼게요", action: "눌러서 내 기록 보기" }
    : undefined;

  return <section ref={hero} className={styles.hero} aria-label="나의 영화 취향 분석">
    <div className={styles.title}>
      {cards.length
        ? <><p className={styles.eyebrow}>{ratedCount}편의 별점으로 분석했어요</p><h1>내가 몰랐던 내 취향<br /><em>{cards.length}가지</em>를 찾았어요</h1></>
        : <><p className={styles.eyebrow}>나의 취향 분석</p><h1>기록이 쌓이면,<br /><em>내 취향</em>이 보여요</h1></>}
    </div>
    <GlassFigure key={isGuest ? "guest" : `account:${user}`} userId={isGuest ? null : user}
      cards={cards} onCardClick={openCard} speech={speech} isSessionChecking={isSessionChecking}
      canRecommend={recommendationGenres.length > 0} onOpenRecommendations={openRecommendations} preview={cards.length === 0 && (ratedFilms.length
        ? <article className={styles.sampleCard} aria-label="내 기록">
          <p className={styles.sampleLabel}>내 기록</p>
          <h2>지금까지<br />{ratedCount}편을 평가했어요</h2>
          <ul className={styles.ratedFilms}>
            {ratedFilms.map(film => <li key={film.id}><span>{film.title}<small>{film.genres.join(" · ")}</small></span><b>★ {film.rating.toFixed(1)}</b></li>)}
          </ul>
          <p className={styles.sampleHint}>{nextStep}</p>
          <button type="button" className={styles.primary} onClick={onRecord}>영화에 별점 남기기<ArrowRight size={16} /></button>
        </article>
        : <article className={styles.sampleCard} aria-label="취향 카드 예시">
          <p className={styles.sampleLabel}>취향 카드 예시</p>
          <h2>SF 영화에 별점을<br />더 후하게 줬어요</h2>
          <dl className={styles.sampleRatings}>
            <div><dt>SF 평균</dt><dd>★ 4.7</dd></div>
            <div><dt>전체 평균</dt><dd>★ 4.1</dd></div>
          </dl>
          <p className={styles.sampleHint}>{remaining > 0 && !ratedCount ? `영화 ${remaining}편에 별점을 남기면 내 취향을 분석해요.` : nextStep}</p>
          <button type="button" className={styles.primary} onClick={onRecord}>
            {isGuest ? "로그인하고 별점 남기기" : "영화에 별점 남기기"}<ArrowRight size={16} />
          </button>
        </article>)
    } />
    {selection && preview && !details && <Modal title="취향 카드" onClose={closeDetail}>
      {archiveError ? (
        <>
          <p role="alert">{archiveError}</p>
          <button onClick={() => void loadFullArchive?.()}>다시 불러오기</button>
        </>
      ) : <ContentSkeleton variant="movie-detail" count={2} label="카드의 영화 기록을 불러오고 있어요" />}
    </Modal>}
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
    {details && selectedIndex >= 0 && <TasteDetail revision={revision} insights={details} index={selectedIndex}
      onChange={index => setSelection({ id: details[index].id, index })}
      onClose={closeDetail} onOpenMovie={onOpenMovie} onLoadRemainingFilms={loadRemainingFilms} />}
    <div className={styles.actions}>
      <button className={styles.primary} onClick={onRecord}><Plus size={20} />영화 기록하기</button>
      <button className={styles.monthLink} onClick={() => onDiary(month)}><span>{Number(month.slice(5))}월의 장면 <strong>{monthlyCount}회</strong></span><span className={styles.miniShelf}>{monthPosters.map(movie => <Image key={movie.id} src={movie.poster} width={40} height={60} sizes="24px" alt="" />)}</span><ArrowRight size={17} /></button>
    </div>
  </section>;
}
