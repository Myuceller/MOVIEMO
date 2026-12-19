"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { ChevronLeft, Plus, RefreshCw } from "lucide-react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { useCrewWorks } from "@/hooks/use-crew-works";
import { useNewGenreMovies } from "@/hooks/use-new-genre-movies";
import { josa } from "@/lib/korean";
import {
  CREW_ROLE_BY_CATEGORY, ROLE_PERSON_NAMES, chooseCategorySeeds, chooseNewGenres, chooseSeeds, describeBasis,
  directionParticle, findLikedGenres, rankRecommendations, summarizeCategories, takePage, toCrewRequests,
  type CategorySummary, type Seed,
} from "@/lib/movie-recommendation";
import { getTodayInSeoul, type FilmLog, type ThemeKey } from "@/lib/scene-model";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { Movie } from "@/types/movie";
import { CategoryStrip, NewGenrePicks, RecommendationHero, RecommendationRow } from "./recommendation-items";
import styles from "./recommendation-page.module.css";

const COMBINED_COUNT = 5;
const CATEGORY_COUNT = 3;
const RANKING_PREVIEW_COUNT = 3;
const ONE_DAY_MS = 86_400_000;

interface RecommendationPageProps {
  movies: ArchiveMovie[];
  /** The latest record of each movie. */
  logs: FilmLog[];
  onOpenMovie: (movie: Movie) => void;
  onRecord: () => void;
}

function useViewingHistory(movies: ArchiveMovie[], logs: FilmLog[]) {
  return useMemo(() => {
    const movieById = new Map(movies.map(movie => [movie.id, movie]));
    const loggedIds = new Set(logs.map(log => log.movieId));
    const titleKey = (movie: Movie) => `${movie.title}|${movie.year}`;
    const watched = logs.flatMap(log => movieById.get(log.movieId) ?? []);
    const watchedTitles = new Set(watched.map(titleKey));
    return {
      movieById,
      categories: summarizeCategories(logs),
      likedGenres: findLikedGenres(logs, movies),
      recordedGenres: watched.map(movie => movie.genres),
      // Only TMDB films have credits to follow; sample films have word IDs.
      canFollow: (movieId: string) => /^[1-9]\d*$/.test(movieId) && movieById.has(movieId),
      isSeen: (movie: Movie) => loggedIds.has(movie.id) || watchedTitles.has(titleKey(movie)),
    };
  }, [movies, logs]);
}

type ViewingHistory = ReturnType<typeof useViewingHistory>;

function useRecommendations(seeds: Seed[], history: ViewingHistory) {
  const { worksByMovie, failed, retry } = useCrewWorks(toCrewRequests(seeds));
  const recommendations = worksByMovie && rankRecommendations({
    seeds,
    worksByMovie,
    categories: history.categories,
    likedGenres: history.likedGenres,
    isSeen: history.isSeen,
  });
  return { recommendations, failed, retry };
}

function LoadState({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (!failed) return <div className={styles.notice}><LoadingIndicator label="영화를 고르는 중이에요" /></div>;
  return <div className={styles.notice}>
    <p>추천 영화를 불러오지 못했어요.</p>
    <button type="button" className={styles.textButton} onClick={retry}>다시 시도</button>
  </div>;
}

function SectionHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className={styles.sectionHeading}><h2>{title}</h2>{children}</div>;
}

function RefreshButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className={styles.textButton} onClick={onClick}>새로 고르기 <RefreshCw size={14} /></button>;
}

function Basis({ categories }: { categories: CategorySummary[] }) {
  const basis = describeBasis(categories);
  if (!basis) return <p className={styles.lead}>별점과 좋아한 장르로 골랐어요.</p>;
  return <p className={styles.lead}>
    <strong>{basis.topLabel}</strong>{basis.particle} 가장 많이 보고,<br />{basis.othersPhrase}
  </p>;
}

function CombinedView({ history, logs, onOpenMovie, onSelectCategory }: {
  history: ViewingHistory;
  logs: FilmLog[];
  onOpenMovie: (movie: Movie) => void;
  onSelectCategory: (category: ThemeKey) => void;
}) {
  const [page, setPage] = useState(0);
  const [today] = useState(() => Math.floor(Date.parse(getTodayInSeoul()) / ONE_DAY_MS));
  const seeds = chooseSeeds(logs, history.canFollow);
  const { recommendations, failed, retry } = useRecommendations(seeds, history);
  const [hero, ...rest] = takePage(recommendations ?? [], page, COMBINED_COUNT);
  const followedTitle = (movieId: string) => history.movieById.get(movieId)?.title ?? "";

  const newGenres = chooseNewGenres(history.recordedGenres, today + page);
  const genreMovies = useNewGenreMovies(newGenres);
  const newPicks = genreMovies.flatMap(({ genre, movies }) => {
    const unseen = movies.filter(movie => movie.poster && !history.isSeen(movie)).slice(0, 10);
    return unseen.length ? [{ genre, movie: unseen[(today + page) % unseen.length] }] : [];
  });
  const showNextPage = () => setPage(value => value + 1);

  return <>
    <header>
      <h1>오늘은 이 영화<br />어때요?</h1>
      {seeds.length > 0
        ? <Basis categories={history.categories} />
        : <p className={styles.lead}>별점을 남기면 취향에 맞는 영화를 골라드릴게요.</p>}
    </header>

    {seeds.length > 0 && (!recommendations || failed) && <LoadState failed={failed} retry={retry} />}
    {seeds.length > 0 && recommendations?.length === 0 && !failed && <p className={styles.notice}>새로 고를 영화를 찾지 못했어요.</p>}
    {hero && <RecommendationHero recommendation={hero} followedTitle={followedTitle(hero.links[0].movieId)} onOpenMovie={onOpenMovie} />}
    {rest.length > 0 && <section>
      <SectionHeading title="취향에 맞는 영화"><RefreshButton onClick={showNextPage} /></SectionHeading>
      {rest.map(item => <RecommendationRow key={item.movie.id} recommendation={item} followedTitle={followedTitle(item.links[0].movieId)} onOpenMovie={onOpenMovie} />)}
    </section>}

    {newPicks.length > 0 && <section>
      <SectionHeading title="오늘은 새롭게">
        {rest.length > 0 ? <small>평소에 안 보던 장르</small> : <RefreshButton onClick={showNextPage} />}
      </SectionHeading>
      <NewGenrePicks picks={newPicks} onOpenMovie={onOpenMovie} />
    </section>}

    <section>
      <SectionHeading title="항목별로 보기"><small>누르면 따로 추천</small></SectionHeading>
      <CategoryStrip categories={history.categories} onSelect={onSelectCategory} />
    </section>
  </>;
}

function CategoryView({ category, history, logs, onOpenMovie, onRecord, onSelectCategory, onBack }: {
  category: CategorySummary;
  history: ViewingHistory;
  logs: FilmLog[];
  onOpenMovie: (movie: Movie) => void;
  onRecord: () => void;
  onSelectCategory: (category: ThemeKey) => void;
  onBack: () => void;
}) {
  const [page, setPage] = useState(0);
  const [isRankingExpanded, setIsRankingExpanded] = useState(false);
  const seeds = chooseCategorySeeds(logs, category.key, history.canFollow);
  const { recommendations, failed, retry } = useRecommendations(seeds, history);
  const shown = takePage(recommendations ?? [], page, CATEGORY_COUNT);
  const person = ROLE_PERSON_NAMES[CREW_ROLE_BY_CATEGORY[category.key]];
  const ranking = logs
    .flatMap(log => {
      const movie = history.movieById.get(log.movieId);
      const score = log.themes[category.key];
      return movie && score !== undefined ? [{ movie, score }] : [];
    })
    .sort((a, b) => b.score - a.score || a.movie.title.localeCompare(b.movie.title));

  return <>
    <header>
      <button type="button" className={styles.back} onClick={onBack}><ChevronLeft size={17} /> 추천</button>
      <h1><em>{category.label}</em>{directionParticle(category.label)} 고른 영화</h1>
      <p className={styles.lead}>{category.label} 점수를 높게 준 영화의 {josa(person, "을", "를")} 따라갔어요.</p>
    </header>
    <CategoryStrip categories={history.categories} selected={category.key} onSelect={onSelectCategory} />

    <section>
      <SectionHeading title="추천">
        {(recommendations?.length ?? 0) > CATEGORY_COUNT && <RefreshButton onClick={() => setPage(value => value + 1)} />}
      </SectionHeading>
      {seeds.length === 0 && <p className={styles.notice}>{category.label}에 3.5점 이상 준 영화가 생기면 골라드릴게요.</p>}
      {seeds.length > 0 && (!recommendations || failed) && <LoadState failed={failed} retry={retry} />}
      {seeds.length > 0 && recommendations?.length === 0 && !failed && <p className={styles.notice}>새로 고를 영화를 찾지 못했어요.</p>}
      {shown.map(item => <RecommendationRow
        key={item.movie.id}
        recommendation={item}
        followedTitle={history.movieById.get(item.links[0].movieId)?.title ?? ""}
        onOpenMovie={onOpenMovie}
      />)}
    </section>

    <section>
      <SectionHeading title={`내 ${category.label} 랭킹`}>
        {ranking.length > RANKING_PREVIEW_COUNT && <button type="button" className={styles.textButton} onClick={() => setIsRankingExpanded(value => !value)}>
          {isRankingExpanded ? "접기" : `전체 ${ranking.length}편`}
        </button>}
      </SectionHeading>
      {ranking.slice(0, isRankingExpanded ? undefined : RANKING_PREVIEW_COUNT).map(({ movie, score }, index) =>
        <button type="button" className={styles.rank} key={movie.id} onClick={() => onOpenMovie(movie)}>
          <i>{index + 1}</i>
          <Image src={movie.poster} alt="" width={96} height={144} sizes="48px" />
          <span>{movie.title}</span>
          <b><em aria-hidden="true">★</em>{score.toFixed(1)}</b>
        </button>)}
      {ranking.length === 0 && <p className={styles.notice}>아직 {category.label} 점수를 준 영화가 없어요.</p>}
      <button type="button" className={styles.addRating} onClick={onRecord}>평가 추가 <Plus size={16} /></button>
    </section>
  </>;
}

export function RecommendationPage({ movies, logs, onOpenMovie, onRecord }: RecommendationPageProps) {
  const [selectedKey, setSelectedKey] = useState<ThemeKey | null>(null);
  const history = useViewingHistory(movies, logs);
  const selected = history.categories.find(category => category.key === selectedKey);

  function selectCategory(category: ThemeKey) {
    setSelectedKey(category);
    // "auto" would scroll smoothly, which stops partway while the view is being replaced.
    window.scrollTo({ top: 0, behavior: "instant" });
  }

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
    {selected
      ? <CategoryView key={selected.key} category={selected} history={history} logs={logs} onOpenMovie={onOpenMovie} onRecord={onRecord} onSelectCategory={selectCategory} onBack={() => setSelectedKey(null)} />
      : <CombinedView history={history} logs={logs} onOpenMovie={onOpenMovie} onSelectCategory={selectCategory} />}
  </div>;
}
