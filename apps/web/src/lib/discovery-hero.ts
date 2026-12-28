import type { DiscoveryHero } from "@/types/discovery";
import type { ArchiveMovie } from "./archive-movies";
import { buildMonthlyPreview } from "./discovery-preview";
import { buildEarlyRatings } from "./early-ratings";
import { buildFigureCards } from "./figure-cards";
import type { AccountId, FilmLog } from "./scene-model";
import { toTasteCardDetails } from "./taste-card-details";
import { buildTasteInsightsFromLatestLogs } from "./taste-insights";

// 첫 조회는 서버에서, 전체 기록을 받은 뒤에는 브라우저에서 같은 카드를 만든다.
export function buildDiscoveryHero(
  movies: ArchiveMovie[],
  logs: FilmLog[],
  latestLogs: FilmLog[],
  userId: AccountId,
  today?: string,
) {
  const { insights, ratedCount } = buildTasteInsightsFromLatestLogs(movies, latestLogs);
  const cards = buildFigureCards(insights);
  const hero: DiscoveryHero = {
    cards,
    ...(cards.length ? {} : { ratedFilms: buildEarlyRatings(movies, latestLogs) }),
    insights: toTasteCardDetails(insights),
    ratedCount,
    ...buildMonthlyPreview(movies, logs, userId, today),
  };
  // 전체 목록은 클라이언트에서 펼칠 때만 필요하고 서버 요약에는 포함하지 않는다.
  const topFilms = insights.find(insight => insight.id === "best")?.films ?? [];
  return { hero, topFilms };
}
