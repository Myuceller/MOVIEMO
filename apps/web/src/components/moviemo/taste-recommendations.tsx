"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useRecommendations, useViewingHistory } from "@/hooks/use-recommendations";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { chooseSeeds, takePage } from "@/lib/movie-recommendation";
import type { FilmLog } from "@/lib/scene-model";
import type { Movie } from "@/types/movie";
import { Basis, LoadState, RecommendationRow, type WatchlistControls } from "./recommendation-items";
import { Modal } from "./ui";
import pageStyles from "./recommendation-page.module.css";
import styles from "./taste-recommendations.module.css";

const PREVIEW_COUNT = 3;

/** 생각 말풍선을 누르면 열리는 추천 창. 취향 페이지와 같은 추천의 앞부분을 보여준다. */
export function TasteRecommendations({ movies, logs, isArchiveReady, archiveError, onLoadArchive, watchlist, onOpenMovie, onSeeAll, onClose }: {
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
  onClose: () => void;
}) {
  const [page, setPage] = useState(0);
  const history = useViewingHistory(movies, logs);
  const seeds = isArchiveReady ? chooseSeeds(logs, history.canFollow) : [];
  const { recommendations, failed, retry } = useRecommendations(seeds, history);
  const shown = takePage(recommendations ?? [], page, PREVIEW_COUNT);

  useEffect(() => {
    if (!isArchiveReady) void onLoadArchive?.();
  }, [isArchiveReady, onLoadArchive]);

  function renderStatus() {
    if (!isArchiveReady) return <LoadState failed={Boolean(archiveError)} retry={() => void onLoadArchive?.()} />;
    if (seeds.length === 0) return <p className={pageStyles.notice}>별점을 남기면 취향에 맞는 영화를 골라드릴게요.</p>;
    if (!recommendations || failed) return <LoadState failed={failed} retry={retry} />;
    if (recommendations.length === 0) return <p className={pageStyles.notice}>새로 고를 영화를 찾지 못했어요.</p>;
    return null;
  }

  return <Modal title="오늘은 이 영화 어때요?" onClose={onClose}>
    <div className={pageStyles.page}>
      {seeds.length > 0 && <Basis categories={history.categories} />}
      {renderStatus()}
      {shown.map(item => <RecommendationRow
        key={item.movie.id}
        recommendation={item}
        followedTitle={history.movieById.get(item.links[0].movieId)?.title ?? ""}
        watchlist={watchlist}
        onOpenMovie={onOpenMovie}
      />)}
      <div className={styles.actions}>
        <button type="button" className={styles.seeAll} onClick={onSeeAll}>자세히 보기</button>
        {(recommendations?.length ?? 0) > PREVIEW_COUNT && <button type="button" className={pageStyles.textButton} onClick={() => setPage(value => value + 1)}>
          새로 고르기 <RefreshCw size={14} aria-hidden="true" />
        </button>}
      </div>
    </div>
  </Modal>;
}
