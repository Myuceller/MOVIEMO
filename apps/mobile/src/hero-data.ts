import { getTranslator, type Locale } from "@moviemo/i18n";
import type { ArchiveLog, Movie, PersonalArchive } from "@moviemo/types";
import type { TasteInsight } from "@moviemo/domain/taste-insights";
import type { ArchiveOverview } from "./archive/overview";
import { figureCard, monthlyPreview } from "./discovery-model";

type HeroSummary = ArchiveOverview["hero"];
export interface HeroData {
  cards: (HeroSummary["cards"][number] & { id: string })[];
  ratedCount: number;
  ratedFilms: NonNullable<HeroSummary["ratedFilms"]>;
  monthlyCount: number;
  monthPosters: Pick<Movie, "id" | "poster" | "title">[];
}

function recentRatings(latest: ArchiveLog[], catalog: Movie[]) {
  const movies = new Map(catalog.map(movie => [movie.id, movie]));
  return latest
    .filter(log => log.rating !== null && movies.has(log.movieId))
    .sort((left, right) => (right.watchedOn || right.createdAt).localeCompare(left.watchedOn || left.createdAt))
    .slice(0, 3)
    .flatMap(log => {
      const movie = movies.get(log.movieId);
      if (!movie || log.rating === null) return [];
      return [{ id: movie.id, title: movie.title, genres: movie.genres.slice(0, 2), rating: log.rating }];
    });
}

export function buildHeroData(
  summary: HeroSummary | undefined,
  archive: PersonalArchive,
  taste: { latest: ArchiveLog[]; insights: TasteInsight[]; ratedCount: number },
  month: string,
  locale: Locale = "ko",
): HeroData {
  // 요약을 보는 동안 기기에 남은 다른 기록과 서버의 카드를 섞지 않는다.
  if (summary) {
    const t = getTranslator(locale);
    const cards = locale === "en" && summary.englishCards ? summary.englishCards : summary.cards;
    return {
      cards: cards.flatMap((card, index) => {
        const insight = summary.insights?.[index];
        return insight ? [{ ...card, id: insight.id }] : [];
      }),
      ratedCount: summary.ratedCount,
      ratedFilms: summary.ratedFilms ?? [],
      monthlyCount: summary.monthlyCount,
      monthPosters: summary.monthPosters.map(movie => ({ ...movie, title: t("영화 포스터") })),
    };
  }
  const preview = monthlyPreview(archive.logs, archive.catalog, month);
  return {
    cards: taste.insights.map(insight => ({ id: insight.id, label: insight.label, ...figureCard(insight, locale) })),
    ratedCount: taste.ratedCount,
    ratedFilms: taste.insights.length ? [] : recentRatings(taste.latest, archive.catalog),
    monthlyCount: preview.count,
    monthPosters: preview.posters,
  };
}
