"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { useRecommendations, useViewingHistory } from "@/hooks/use-recommendations";
import { takePage } from "@moviemo/domain/movie-recommendation";
import type { FilmLog } from "@moviemo/domain";
import type { ArchiveMovie, Movie } from "@moviemo/types";
import { Basis, LoadState, RecommendationRow, type WatchlistControls } from "./recommendation-items";
import { TasteRecommendationActions, TasteRecommendationsSkeleton, TASTE_RECOMMENDATION_COUNT } from "./taste-recommendations-layout";
import pageStyles from "./recommendation-page.module.css";
import styles from "./taste-recommendations.module.css";

/** 생각 말풍선을 누르면 열리는 추천 창. 취향 페이지와 같은 추천의 앞부분을 보여준다. */
export function TasteRecommendations({ movies, logs, isArchiveReady, archiveError, onLoadArchive, watchlist, onOpenMovie, onSeeAll }: {
  movies: ArchiveMovie[];
  /** The latest record of each movie. */
  logs: FilmLog[];
  /** The discovery page starts without the records; they are loaded when this opens. */
  isArchiveReady: boolean;
  archiveError?: string | null;
  onLoadArchive?: () => Promise<unknown>;
  watchlist: WatchlistControls;
  onOpenMovie: (movie: Movie) => void;
  onSeeAll: () => void;
}) {
  const { t } = useI18n();
  const [page, setPage] = useState(0);
  const history = useViewingHistory(movies, logs);
  const seeds = isArchiveReady ? history.getSeeds("overall") : [];
  const { recommendations, failed, retry } = useRecommendations(seeds, history);
  const shown = takePage(recommendations ?? [], page, TASTE_RECOMMENDATION_COUNT);
  const canRefresh = (recommendations?.length ?? 0) > TASTE_RECOMMENDATION_COUNT;

  if (!isArchiveReady && !archiveError) return <TasteRecommendationsSkeleton onSeeAll={onSeeAll} />;

  function renderStatus() {
    if (!isArchiveReady) return <LoadState failed={Boolean(archiveError)} retry={() => void onLoadArchive?.()} />;
    if (seeds.length === 0) return <p className={pageStyles.notice}>{t("별점을 남기면 취향에 맞는 영화를 골라드릴게요.")}</p>;
    if (!recommendations || failed) return <LoadState failed={failed} retry={retry} />;
    if (recommendations.length === 0) return <p className={pageStyles.notice}>{t("새로 고를 영화를 찾지 못했어요.")}</p>;
    return null;
  }

  return (
    <div className={`${pageStyles.page} ${styles.preview}`}>
      {seeds.length > 0 && <Basis categories={history.categories} />}
      {renderStatus()}
      {shown.map(item => <RecommendationRow
        key={item.movie.id}
        recommendation={item}
        followedTitle={history.movieById.get(item.links[0].movieId)?.title ?? ""}
        watchlist={watchlist}
        onOpenMovie={onOpenMovie}
      />)}
      <TasteRecommendationActions
        onSeeAll={onSeeAll}
        onRefresh={canRefresh ? () => setPage(value => value + 1) : undefined}
      />
    </div>
  );
}
