"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, RefreshCw } from "lucide-react";
import { fetchMovies } from "@/lib/api/movies";
import { hasFinalConsonant } from "@/lib/korean";
import { pickRecommendedMovies, RECOMMENDATION_COUNT, type RecommendationGenre, type RecommendedMovie } from "@/lib/taste-recommendation";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import type { Movie } from "@/types/movie";
import { Modal } from "./ui";
import styles from "./taste-recommendations.module.css";

/** 추천 근거로 쓰는 좋아하는 장르 수. */
const GENRES_PER_REQUEST = 2;
/** TMDB 장르별 인기 목록에서 확인할 최대 페이지. 넘으면 처음부터 다시 추천한다. */
const LAST_CATALOG_PAGE = 5;

type RecommendationState =
  | { status: "loading" }
  | { status: "success"; recommendations: RecommendedMovie[] }
  | { status: "error"; message: string };

async function loadRecommendations({ genres, catalogPage, watchedMovieIds, shownMovieIds, signal }: {
  genres: RecommendationGenre[];
  catalogPage: number;
  watchedMovieIds: ReadonlySet<string>;
  shownMovieIds: ReadonlySet<string>;
  signal: AbortSignal;
}) {
  const moviesByGenre = await Promise.all(genres.map(async genre => {
    const response = await fetchMovies("", catalogPage, signal, undefined, { genreId: genre.tmdbGenreId });
    return { genre, movies: response.data };
  }));
  return pickRecommendedMovies({ moviesByGenre, watchedMovieIds, shownMovieIds });
}

/** 생각 말풍선을 누르면 열리는, 내 취향 장르 기반 추천 창. */
export function TasteRecommendations({ genres, watchedMovieIds, onOpenMovie, onClose }: {
  genres: RecommendationGenre[];
  watchedMovieIds: ReadonlySet<string>;
  onOpenMovie: (movie: Movie) => void;
  onClose: () => void;
}) {
  const [state, setState] = useState<RecommendationState>({ status: "loading" });
  // attempt는 같은 페이지를 다시 시도할 때 요청을 새로 보내기 위한 값이다.
  const [request, setRequest] = useState({ catalogPage: 1, attempt: 0 });
  const shownMovieIds = useRef(new Set<string>());
  const requestGenres = useMemo(() => genres.slice(0, GENRES_PER_REQUEST), [genres]);

  useEffect(() => {
    const controller = new AbortController();
    async function showRecommendations() {
      setState({ status: "loading" });
      try {
        const options = { genres: requestGenres, watchedMovieIds, shownMovieIds: shownMovieIds.current, signal: controller.signal };
        let recommendations = await loadRecommendations({ ...options, catalogPage: request.catalogPage });
        // 이 페이지에서 새 영화를 못 찾으면 다음 페이지를 한 번 더 확인한다.
        if (recommendations.length === 0 && request.catalogPage < LAST_CATALOG_PAGE) {
          recommendations = await loadRecommendations({ ...options, catalogPage: request.catalogPage + 1 });
        }
        if (controller.signal.aborted) return;
        for (const { movie } of recommendations) shownMovieIds.current.add(movie.id);
        setState({ status: "success", recommendations });
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({ status: "error", message: error instanceof Error ? error.message : "추천 영화를 불러오지 못했어요." });
      }
    }
    void showRecommendations();
    return () => controller.abort();
  }, [request, requestGenres, watchedMovieIds]);

  function showOtherRecommendations() {
    if (request.catalogPage >= LAST_CATALOG_PAGE) {
      shownMovieIds.current.clear();
      setRequest({ catalogPage: 1, attempt: 0 });
      return;
    }
    setRequest(current => ({ catalogPage: current.catalogPage + 1, attempt: 0 }));
  }

  function retryRecommendations() {
    setRequest(current => ({ ...current, attempt: current.attempt + 1 }));
  }

  const [favouriteGenre, secondGenre] = requestGenres;
  return <Modal title="오늘은 이 영화 어때요?" onClose={onClose}>
    <p className={styles.basis}>
      {favouriteGenre && favouriteGenre.myAverage !== null
        ? <>가장 후하게 평가한 <strong>{favouriteGenre.name}</strong>(내 평균 ★{favouriteGenre.myAverage.toFixed(1)})</>
        : <>좋아하는 장르 <strong>{favouriteGenre?.name}</strong></>}
      {secondGenre && <>{hasFinalConsonant(favouriteGenre.name) ? "과" : "와"} <strong>{secondGenre.name}</strong></>}에서 아직 기록하지 않은 영화를 골랐어요.
    </p>
    {state.status === "loading" && (
      <div className={styles.status}>
        <ContentSkeleton variant="movie-rows" count={RECOMMENDATION_COUNT} label="취향에 맞는 영화를 찾고 있어요" />
      </div>
    )}
    {state.status === "error" && <div role="alert" className={styles.status}>
      <p>{state.message}</p>
      <button type="button" className={styles.secondary} onClick={retryRecommendations}>다시 시도</button>
    </div>}
    {state.status === "success" && state.recommendations.length === 0 && <p role="status" className={styles.status}>
      지금은 새로 추천할 영화가 없어요. 다른 영화 추천을 눌러보세요.
    </p>}
    {state.status === "success" && state.recommendations.length > 0 && <ul className={styles.list}>
      {state.recommendations.map(({ movie, genre }) => <li key={movie.id}>
        <button type="button" className={styles.movie} onClick={() => onOpenMovie(movie)}>
          {movie.poster && <Image src={movie.poster} width={84} height={126} sizes="84px" alt="" className={styles.poster} />}
          <span className={styles.movieText}>
            <span className={styles.genre}>{genre.name}</span>
            <strong>{movie.title}</strong>
            <span className={styles.meta}>
              {[movie.year, movie.rating !== null && `관객 평점 ★${movie.rating.toFixed(1)}`].filter(Boolean).join(" · ")}
            </span>
          </span>
          <ArrowRight size={18} aria-hidden="true" className={styles.arrow} />
        </button>
      </li>)}
    </ul>}
    <button type="button" className={styles.secondary} disabled={state.status === "loading"} onClick={showOtherRecommendations}>
      <RefreshCw size={16} aria-hidden="true" />다른 영화 추천
    </button>
  </Modal>;
}
