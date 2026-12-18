import type { TasteInsight } from "./taste-insights";

export interface FigureCard { label: string; title: string; lines: string[] }

/**
 * A short teaser of each analysis card for the figure's fanned-out row. The figure draws every line on a single
 * line, so only the headline number and the short stats go here; the full sentence lives in the opened card.
 */
export function buildFigureCards(insights: TasteInsight[]): FigureCard[] {
  return insights.map(insight => {
    if (insight.rank) {
      const lines = insight.rank.liked.slice(0, 3).map((genre, index) => `${index + 1}위 ${genre.name}`);
      return { label: insight.label, title: "좋아한 순", lines };
    }
    if (insight.id === "best") {
      const titles = insight.films.slice(0, 3).map(({ movie }) => movie.title);
      const remainingCount = insight.films.length - titles.length;
      if (remainingCount > 0) titles.push(`외 ${remainingCount}편`);
      return { label: insight.label, title: `${insight.big} · ${insight.name}`, lines: titles };
    }
    const stats = insight.stats.map(([label, value]) => `${label} ${value}`);
    return { label: insight.label, title: insight.name, lines: [insight.big, ...stats].slice(0, 4) };
  });
}
