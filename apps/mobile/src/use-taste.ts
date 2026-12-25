import { useMemo } from "react";
import { getLatestLogsByMovie } from "@moviemo/domain";
import { buildTasteInsightsFromLatestLogs } from "@moviemo/domain/taste-insights";
import { useAuth } from "./auth";
import { useArchive } from "./archive";

// 재관람 기록은 일지에 모두 남지만, 취향과 평균은 웹과 마찬가지로 영화별 최신 기록을 사용한다.
export function useTaste() {
  const { session } = useAuth();
  const userId = session?.user.id ?? "";
  const { archive } = useArchive();
  const latest = useMemo(() => {
    const entries = archive.logs.map(log => ({ ...log, userId }));
    return getLatestLogsByMovie(entries, userId);
  }, [archive.logs, userId]);
  return useMemo(() => {
    const analysis = buildTasteInsightsFromLatestLogs(archive.catalog, latest);
    return { ...analysis, latest };
  }, [archive.catalog, latest]);
}
