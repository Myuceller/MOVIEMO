"use client";

import { useI18n } from "@moviemo/i18n/client";
import { trackFeature } from "@/lib/analytics/events";

import dynamic from "next/dynamic";
import { lazy, Suspense, use, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { TASTE_CARD_POSTER_COUNT, type TasteCardFilmTitle } from "@/lib/taste-card-details";
import type { AccountId, FilmLog } from "@/lib/scene-model";
import { findRecommendationGenres } from "@/lib/taste-recommendation";
import type { Movie } from "@/types/movie";
import { MIN_RATINGS_FOR_INSIGHTS, type DiscoveryHero } from "@/types/discovery";
import { Modal } from "./ui";
import { GlassFigure } from "./glass-figure";
import { localizeTasteCards } from "@/lib/taste-labels";
import { SampleTasteCard, TasteHeroFrame } from "./taste-hero-frame";
import { TasteRecommendationsSkeleton } from "./taste-recommendations-layout";
import type { WatchlistControls } from "./recommendation-items";
import styles from "./taste-hero.module.css";

// 계정 데이터 없이 계산 모듈만 공유한다. 재방문 시 완료된 Promise를 읽어 로딩 화면을 건너뛴다.
let heroModule: Promise<typeof import("@/lib/discovery-hero")> | undefined;

function createHeroLoader() {
  let pending: typeof heroModule;
  return () => {
    if (pending) return pending;
    if (!heroModule) {
      heroModule = import("@/lib/discovery-hero");
      heroModule.catch(() => { heroModule = undefined; });
    }
    pending = heroModule;
    return pending;
  };
}

const loadTasteDetail = () => import("./taste-detail");
const LazyTasteDetail = lazy(() => loadTasteDetail().then(module => ({ default: module.TasteDetail })));
const TasteRecommendations = dynamic(() => import("./taste-recommendations").then(module => module.TasteRecommendations), {
  loading: () => <TasteRecommendationsSkeleton />,
});

interface TasteHeroProps {
  movies: ArchiveMovie[];
  logs: FilmLog[];
  latestLogs: FilmLog[];
  user: AccountId;
  preview?: DiscoveryHero;
  revision?: number;
  loadRemainingTopFilms?: (revision: number, signal: AbortSignal) => Promise<TasteCardFilmTitle[]>;
  loadFullArchive?: () => Promise<unknown>;
  archiveError?: string | null;
  watchlist: WatchlistControls;
  onDismissGuide?: () => void;
  onRecord: () => void; onOpenMovie: (movieId: string) => void; onDiary: (month: string) => void;
  onOpenRecommendedMovie: (movie: Movie) => void;
  /** 취향 페이지로 이동한다. */
  onSeeRecommendations: () => void;
}

export function TasteHero({ fallback, ...props }: TasteHeroProps & { fallback: ReactNode }) {
  const [loadHeroModule] = useState(createHeroLoader);
  return (
    <Suspense fallback={fallback}>
      <TasteHeroContent {...props} loadHeroModule={loadHeroModule} />
    </Suspense>
  );
}

function TasteHeroContent({
  movies, logs, latestLogs, user, preview: currentPreview, revision, loadHeroModule, loadRemainingTopFilms,
  loadFullArchive, archiveError, watchlist, onRecord, onDismissGuide, onOpenMovie, onOpenRecommendedMovie, onSeeRecommendations, onDiary,
}: TasteHeroProps & { loadHeroModule: ReturnType<typeof createHeroLoader> }) {
  const { locale, t } = useI18n();
  const [selection, setSelection] = useState<{ id?: string; index: number; origin?: DOMRect } | null>(null);
  // 서버 요약에서 전체 기록으로 바뀔 때 계산 코드를 받는 동안 열린 카드를 유지한다.
  const deferredPreview = useDeferredValue(currentPreview);
  const preview = currentPreview ?? deferredPreview;
  const heroSource = preview ?? use(loadHeroModule()).buildDiscoveryHero;
  const { hero: heroData, topFilms } = useMemo(
    () => typeof heroSource === "function"
      ? heroSource(movies, logs, latestLogs, user)
      : { hero: heroSource, topFilms: undefined },
    [heroSource, movies, logs, latestLogs, user],
  );
  const { ratedCount, monthlyCount, monthPosters, ratedFilms: earlyRatings = [] } = heroData;
  const { cards, insights: details } = useMemo(
    () => localizeTasteCards(heroData, locale, t),
    [heroData, locale, t],
  );
  // 실제로 열 수 있는 카드가 생긴 경우에만 상세 화면을 미리 준비한다.
  const hasCards = cards.length > 0;
  const [detailModule, setDetailModule] = useState<typeof import("./taste-detail")>();
  useEffect(() => {
    if (!hasCards || detailModule) return;
    // 미리 받기에 실패하면 카드를 열 때 LazyTasteDetail이 다시 요청한다.
    void loadTasteDetail().then(setDetailModule).catch(() => undefined);
  }, [hasCards, detailModule]);
  // 이미 받은 화면은 첫 클릭에도 Suspense의 로딩 모달을 거치지 않는다.
  const TasteDetail = detailModule?.TasteDetail ?? LazyTasteDetail;
  const recommendationGenres = useMemo(() => findRecommendationGenres(heroData.insights), [heroData.insights]);
  const [isRecommendationOpen, setIsRecommendationOpen] = useState(false);
  const selectedIndex = selection?.id && details
    ? details.findIndex(insight => insight.id === selection.id)
    : Math.min(selection?.index ?? -1, (details ?? cards).length - 1);
  const loadRemainingFilms = useCallback(async (signal: AbortSignal) => {
    if (topFilms) {
      return topFilms.slice(TASTE_CARD_POSTER_COUNT).map(({ movie }) => ({ id: movie.id, title: movie.title }));
    }
    if (!loadRemainingTopFilms || revision === undefined) throw new Error(t("영화 목록을 불러올 수 없어요."));
    return loadRemainingTopFilms(revision, signal);
  }, [topFilms, loadRemainingTopFilms, revision, t]);
  const hero = useRef<HTMLElement>(null);
  const openedFrom = useRef<HTMLButtonElement | null>(null);
  function openCard(index: number) {
    trackFeature("taste_card_selected");
    openedFrom.current = hero.current?.querySelector<HTMLButtonElement>(`[data-taste-card="${index}"]`) ?? null;
    setSelection({ id: details?.[index]?.id, index, origin: openedFrom.current?.getBoundingClientRect() });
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
  const remaining = Math.max(0, MIN_RATINGS_FOR_INSIGHTS - ratedCount);
  // 기록은 있지만 카드가 아직 없으면, 예시 대신 본인 기록을 보여준다.
  const nextStep = remaining > 0 ? t("영화 {count}편만 더 평가하면 내 취향을 분석해요.", { count: remaining }) : t("더 많은 영화에 별점을 남기면 취향을 발견할 수 있어요.");
  const speech = earlyRatings.length && !cards.length
    ? { label: t("내 기록 보기"), text: remaining > 0 ? t("{count}편만 더 알려주면 취향을 읽어볼게요", { count: remaining }) : t("조금 더 알려주면 취향을 읽어볼게요"), action: t("눌러서 내 기록 보기") }
    : undefined;

  return <TasteHeroFrame
    heroRef={hero}
    cardCount={cards.length}
    ratedCount={ratedCount}
    monthlyCount={monthlyCount}
    monthPosters={monthPosters}
    onRecord={onRecord}
    onDismissGuide={onDismissGuide}
    onDiary={onDiary}
  >
    <GlassFigure key={user} userId={user}
      cards={cards} onCardClick={openCard} speech={speech} isSessionChecking={false}
      canRecommend={recommendationGenres.length > 0} onOpenRecommendations={openRecommendations} preview={cards.length === 0 && (earlyRatings.length
        ? <article className={styles.sampleCard} aria-label={t("내 기록")}>
          <p className={styles.sampleLabel}>{t("내 기록")}</p>
          <h2>{t("지금까지")}<br />{t("{count}편을 평가했어요", { count: ratedCount })}</h2>
          <ul className={styles.ratedFilms}>
            {earlyRatings.map(film => <li key={film.id}><span>{film.title}<small>{film.genres.map(genre => t(genre)).join(" · ")}</small></span><b>★ {film.rating.toFixed(1)}</b></li>)}
          </ul>
          <p className={styles.sampleHint}>{nextStep}</p>
          <button type="button" className={styles.primary} onClick={onRecord}>{t("영화에 별점 남기기")}<ArrowRight size={16} /></button>
        </article>
        : <SampleTasteCard hint={ratedCount ? nextStep : undefined} onRecord={onRecord} />)
    } />
    {isRecommendationOpen && <Modal title={t("오늘은 이 영화 어때요?")} onClose={() => setIsRecommendationOpen(false)}>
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
        <Modal title={t("취향 카드")} onClose={closeDetail}>
          <LoadingIndicator label={t("카드를 불러오고 있어요")} />
        </Modal>
      }>
        <TasteDetail
          origin={selection?.origin}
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
