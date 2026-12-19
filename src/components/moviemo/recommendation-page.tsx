"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useNewGenreMovies } from "@/hooks/use-new-genre-movies";
import { useRecommendations, useViewingHistory, type ViewingHistory } from "@/hooks/use-recommendations";
import { chooseNewGenres, chooseSeeds, takePage } from "@/lib/movie-recommendation";
import { getTodayInSeoul, type FilmLog, type ThemeKey } from "@/lib/scene-model";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { Movie } from "@/types/movie";
import { CategoryLists, CategoryTop } from "./recommendation-category";
import {
  Basis, CategoryTabs, LoadState, NewGenrePicks, RecommendationHero, RecommendationRow, type WatchlistControls,
} from "./recommendation-items";
import styles from "./recommendation-page.module.css";

const COMBINED_COUNT = 5;
const ONE_DAY_MS = 86_400_000;

interface RecommendationPageProps {
  movies: ArchiveMovie[];
  /** The latest record of each movie. */
  logs: FilmLog[];
  watchlist: WatchlistControls;
  onOpenMovie: (movie: Movie) => void;
  onRecord: () => void;
}

function SectionHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className={styles.sectionHeading}><h2>{title}</h2>{children}</div>;
}

function RefreshButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className={styles.textButton} onClick={onClick}>새로 고르기 <RefreshCw size={14} /></button>;
}

/** The recommendation that weighs every category, plus films from genres not watched yet. */
function useCombinedPicks(history: ViewingHistory, logs: FilmLog[]) {
  const [page, setPage] = useState(0);
  const [today] = useState(() => Math.floor(Date.parse(getTodayInSeoul()) / ONE_DAY_MS));
  const seeds = chooseSeeds(logs, history.canFollow);
  const { recommendations, failed, retry } = useRecommendations(seeds, history);
  const [hero, ...rest] = takePage(recommendations ?? [], page, COMBINED_COUNT);

  const newGenres = chooseNewGenres(history.recordedGenres, today + page);
  const genreMovies = useNewGenreMovies(newGenres);
  const newPicks = genreMovies.flatMap(({ genre, movies }) => {
    const unseen = movies.filter(movie => movie.poster && !history.isSeen(movie)).slice(0, 10);
    return unseen.length ? [{ genre, movie: unseen[(today + page) % unseen.length] }] : [];
  });

  return {
    hasSeeds: seeds.length > 0,
    recommendations,
    failed,
    retry,
    hero,
    rest,
    newPicks,
    followedTitle: (movieId: string) => history.movieById.get(movieId)?.title ?? "",
    showNextPage: () => setPage(value => value + 1),
  };
}

type CombinedPicks = ReturnType<typeof useCombinedPicks>;

interface CombinedProps {
  picks: CombinedPicks;
  watchlist: WatchlistControls;
  onOpenMovie: (movie: Movie) => void;
}

function CombinedTop({ history, picks, watchlist, onOpenMovie }: CombinedProps & { history: ViewingHistory }) {
  const { hasSeeds, recommendations, failed, retry, hero, followedTitle } = picks;
  return <>
    <header>
      <h1>오늘은 이 영화<br />어때요?</h1>
      {hasSeeds
        ? <Basis categories={history.categories} />
        : <p className={styles.lead}>별점을 남기면 취향에 맞는 영화를 골라드릴게요.</p>}
    </header>

    {hasSeeds && (!recommendations || failed) && <LoadState failed={failed} retry={retry} />}
    {hasSeeds && recommendations?.length === 0 && !failed && <p className={styles.notice}>새로 고를 영화를 찾지 못했어요.</p>}
    {hero && <RecommendationHero recommendation={hero} followedTitle={followedTitle(hero.links[0].movieId)} watchlist={watchlist} onOpenMovie={onOpenMovie} />}
  </>;
}

function CombinedLists({ picks, watchlist, onOpenMovie }: CombinedProps) {
  const { rest, newPicks, followedTitle, showNextPage } = picks;
  return <>
    {rest.length > 0 && <section>
      <SectionHeading title="취향에 맞는 영화"><RefreshButton onClick={showNextPage} /></SectionHeading>
      {rest.map(item => <RecommendationRow key={item.movie.id} recommendation={item} followedTitle={followedTitle(item.links[0].movieId)} watchlist={watchlist} onOpenMovie={onOpenMovie} />)}
    </section>}

    {newPicks.length > 0 && <section>
      <SectionHeading title="오늘은 새롭게">
        {rest.length > 0 ? <small>평소에 안 보던 장르</small> : <RefreshButton onClick={showNextPage} />}
      </SectionHeading>
      <NewGenrePicks picks={newPicks} watchlist={watchlist} onOpenMovie={onOpenMovie} />
    </section>}
  </>;
}

function RecommendationTabsView({ history, logs, watchlist, onOpenMovie, onRecord }: Omit<RecommendationPageProps, "movies"> & {
  history: ViewingHistory;
}) {
  /** null is the combined tab. */
  const [selectedKey, setSelectedKey] = useState<ThemeKey | null>(null);
  const picks = useCombinedPicks(history, logs);
  const selected = history.categories.find(category => category.key === selectedKey);
  const categoryProps = { history, logs, onOpenMovie, onRecord };

  return <>
    <div className={styles.spotlight}>
      {/* Every tab's top is laid out in the same place, so the tabs below never move. */}
      <div className={styles.topStack}>
        <div className={selected ? styles.hiddenTop : undefined}>
          <CombinedTop history={history} picks={picks} watchlist={watchlist} onOpenMovie={onOpenMovie} />
        </div>
        {history.categories.map(category => <div key={category.key} className={category.key === selectedKey ? undefined : styles.hiddenTop}>
          <CategoryTop category={category} {...categoryProps} />
        </div>)}
      </div>
    </div>
    <CategoryTabs categories={history.categories} selected={selectedKey} onSelect={setSelectedKey} />
    <div className={styles.tabContent}>
      {selected
        ? <CategoryLists key={selected.key} category={selected} watchlist={watchlist} {...categoryProps} />
        : <CombinedLists picks={picks} watchlist={watchlist} onOpenMovie={onOpenMovie} />}
    </div>
  </>;
}

export function RecommendationPage({ movies, logs, watchlist, onOpenMovie, onRecord }: RecommendationPageProps) {
  const history = useViewingHistory(movies, logs);

  if (logs.length === 0) {
    return <div className={styles.page}>
      <header>
        <h1>오늘은 이 영화<br />어때요?</h1>
        <p className={styles.lead}>본 영화를 기록하면 취향에 맞춰 골라드려요.</p>
      </header>
      <button type="button" className={`${styles.pill} ${styles.firstRecord}`} onClick={onRecord}>첫 영화 기록하기</button>
    </div>;
  }

  return <div className={styles.page}>
    <RecommendationTabsView history={history} logs={logs} watchlist={watchlist} onOpenMovie={onOpenMovie} onRecord={onRecord} />
  </div>;
}
