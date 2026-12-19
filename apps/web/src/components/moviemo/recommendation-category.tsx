"use client";

import Image from "next/image";
import { useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { useRecommendations, type ViewingHistory } from "@/hooks/use-recommendations";
import { josa } from "@/lib/korean";
import {
  CREW_ROLE_BY_CATEGORY, ROLE_PERSON_NAMES, chooseCategorySeeds, directionParticle, takePage,
  type CategorySummary,
} from "@/lib/movie-recommendation";
import type { FilmLog, ThemeKey } from "@/lib/scene-model";
import type { Movie } from "@/types/movie";
import { LoadState, RecommendationRow, type WatchlistControls } from "./recommendation-items";
import styles from "./recommendation-page.module.css";

const CATEGORY_COUNT = 3;
const RANKING_PREVIEW_COUNT = 5;

interface CategoryProps {
  category: CategorySummary;
  history: ViewingHistory;
  /** The latest record of each movie. */
  logs: FilmLog[];
  onOpenMovie: (movie: Movie) => void;
  onRecord: () => void;
}

/** The films the user rated in this category, best first. */
function rankFilms(logs: FilmLog[], category: ThemeKey, history: ViewingHistory) {
  return logs
    .flatMap(log => {
      const movie = history.movieById.get(log.movieId);
      const score = log.themes[category];
      return movie && score !== undefined ? [{ movie, score }] : [];
    })
    .sort((a, b) => b.score - a.score || a.movie.title.localeCompare(b.movie.title));
}

/** Title, average and rated films of one category, shown where the combined tab has its top pick. */
export function CategoryTop({ category, history, logs, onOpenMovie, onRecord }: CategoryProps) {
  const films = rankFilms(logs, category.key, history);
  const canRecommend = chooseCategorySeeds(logs, category.key, history.canFollow).length > 0;
  const person = ROLE_PERSON_NAMES[CREW_ROLE_BY_CATEGORY[category.key]];

  return <>
    <header>
      <h1><em>{category.label}</em>{directionParticle(category.label)}<br />고른 영화</h1>
      {category.average === null
        ? <p className={styles.stat}><span>아직 평가한 영화가 없어요</span></p>
        : <p className={styles.stat}>
          {category.count}편 평가 <span aria-hidden="true">·</span> 평균
          <b><em aria-hidden="true">★</em>{category.average.toFixed(1)}</b>
        </p>}
      <p className={styles.lead}>
        {canRecommend
          ? `${category.label} 점수를 높게 준 영화의 ${josa(person, "을", "를")} 따라갔어요.`
          : `${category.label}에 3.5점 이상 준 영화가 생기면 골라드릴게요.`}
      </p>
    </header>
    <div className={styles.ratedFilms}>
      {films.map(({ movie, score }) => <button
        type="button"
        className={styles.ratedFilm}
        key={movie.id}
        aria-label={`${movie.title} ${category.label} ${score.toFixed(1)}점`}
        onClick={() => onOpenMovie(movie)}
      >
        <Image src={movie.poster} alt="" width={472} height={708} sizes="(max-width: 640px) 34vw, 236px" />
        <b><em aria-hidden="true">★</em>{score.toFixed(1)}</b>
      </button>)}
      <button type="button" className={styles.addFilm} onClick={onRecord}><Plus size={26} aria-hidden="true" />평가 추가</button>
    </div>
  </>;
}

/** Recommendations and the full ranking of one category, shown under the tabs. */
export function CategoryLists({ category, history, logs, watchlist, onOpenMovie, onRecord }: CategoryProps & {
  watchlist: WatchlistControls;
}) {
  const [page, setPage] = useState(0);
  const [isRankingExpanded, setIsRankingExpanded] = useState(false);
  const seeds = chooseCategorySeeds(logs, category.key, history.canFollow);
  const { recommendations, failed, retry } = useRecommendations(seeds, history);
  const shown = takePage(recommendations ?? [], page, CATEGORY_COUNT);
  const films = rankFilms(logs, category.key, history);

  return <>
    <section>
      <div className={styles.sectionHeading}>
        <h2>추천</h2>
        {(recommendations?.length ?? 0) > CATEGORY_COUNT && <button type="button" className={styles.textButton} onClick={() => setPage(value => value + 1)}>
          새로 고르기 <RefreshCw size={14} />
        </button>}
      </div>
      {seeds.length === 0 && <p className={styles.notice}>아직 고를 영화가 없어요.</p>}
      {seeds.length > 0 && (!recommendations || failed) && <LoadState failed={failed} retry={retry} />}
      {seeds.length > 0 && recommendations?.length === 0 && !failed && <p className={styles.notice}>새로 고를 영화를 찾지 못했어요.</p>}
      {shown.map(item => <RecommendationRow
        key={item.movie.id}
        recommendation={item}
        followedTitle={history.movieById.get(item.links[0].movieId)?.title ?? ""}
        watchlist={watchlist}
        onOpenMovie={onOpenMovie}
      />)}
    </section>

    {films.length > 0 && <section>
      <div className={styles.sectionHeading}>
        <h2>내 {category.label} 랭킹</h2>
        {films.length > RANKING_PREVIEW_COUNT && <button type="button" className={styles.textButton} onClick={() => setIsRankingExpanded(value => !value)}>
          {isRankingExpanded ? "접기" : `전체 ${films.length}편`}
        </button>}
      </div>
      {films.slice(0, isRankingExpanded ? undefined : RANKING_PREVIEW_COUNT).map(({ movie, score }, index) =>
        <button type="button" className={styles.rank} key={movie.id} onClick={() => onOpenMovie(movie)}>
          <i>{index + 1}</i>
          <Image src={movie.poster} alt="" width={96} height={144} sizes="48px" />
          <span>{movie.title}</span>
          <b><em aria-hidden="true">★</em>{score.toFixed(1)}</b>
        </button>)}
      <button type="button" className={styles.addRating} onClick={onRecord}>평가 추가 <Plus size={16} /></button>
    </section>}
  </>;
}
