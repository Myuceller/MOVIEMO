"use client";

import { useMemo, useState } from "react";
import type { FilmLog } from "@moviemo/domain";
import { buildRecommendationHistory, toCrewRequests, type Seed } from "@moviemo/domain/movie-recommendation";
import type { ArchiveMovie } from "@moviemo/types";
import { useCrewWorks } from "@/hooks/use-crew-works";
import { getTodayInSeoul } from "@/lib/scene-model";

export function useViewingHistory(movies: ArchiveMovie[], logs: FilmLog[]) {
  return useMemo(() => buildRecommendationHistory(movies, logs), [movies, logs]);
}

export type ViewingHistory = ReturnType<typeof useViewingHistory>;

/** 제작진 조회 중인 상태와 조회 결과가 비어 있는 상태를 구분한다. */
export function useRecommendations(seeds: Seed[], history: ViewingHistory) {
  const { worksByMovie, failed, retry } = useCrewWorks(toCrewRequests(seeds));
  const [dayKey] = useState(getTodayInSeoul);
  const recommendations = worksByMovie && history.recommendForDay(seeds, worksByMovie, dayKey);
  return { recommendations, dayKey, failed, retry };
}
