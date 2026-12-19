import type { TasteInsight } from "./taste-insights";

export const TASTE_CARD_POSTER_COUNT = 3;

export type TasteCardFilmTitle = { id: string; title: string };

export type TasteCardDetail = Omit<TasteInsight, "short" | "films"> & {
  films: (TasteCardFilmTitle & { poster: string; rating: number | null })[];
  totalFilmCount: number;
};

export function toTasteCardDetails(insights: TasteInsight[]): TasteCardDetail[] {
  return insights.map(insight => ({
    id: insight.id,
    hue: insight.hue,
    label: insight.label,
    big: insight.big,
    name: insight.name,
    sentence: insight.sentence,
    ...(insight.compare && { compare: insight.compare }),
    ...(insight.bars && { bars: insight.bars }),
    ...(insight.rank && { rank: insight.rank }),
    stats: insight.stats,
    totalFilmCount: insight.films.length,
    films: insight.rank ? [] : insight.films.slice(0, TASTE_CARD_POSTER_COUNT).map(({ movie, log }) => ({
      id: movie.id,
      title: movie.title,
      poster: movie.poster,
      rating: log.rating,
    })),
  }));
}
