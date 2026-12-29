import type { Locale, Translator } from "@moviemo/i18n";
import type { FigureCard } from "@/lib/figure-cards";
import type { TasteCardDetail } from "@/lib/taste-card-details";
import type { DiscoveryHero } from "@/types/discovery";

function insightName(insight: TasteCardDetail, t: Translator) {
  switch (insight.id) {
    case "dir":
    case "pub":
      return insight.name;
    case "best":
      return t("{count}편", { count: insight.totalFilmCount });
    case "dec": {
      // The compact preview carries a decade label, but no release dates.
      const decade = Number.parseInt(insight.name, 10);
      return Number.isFinite(decade) ? t("{decade}년대", { decade }) : insight.name;
    }
    case "run":
      return t(insight.compare?.valueLabel ?? insight.name);
    default:
      return t(insight.name);
  }
}

function describeInsight(insight: TasteCardDetail, name: string, t: Translator) {
  const { compare, totalFilmCount: count } = insight;
  if (insight.id === "best") return t("가장 높은 별점을 받은 영화는 {count}편이에요.", { count });
  if (insight.id === "theme") return t("{category}에 가장 후하게 점수를 줬어요.", { category: name });
  if (!compare) return insight.sentence;
  const score = compare.value.toFixed(1);
  if (insight.id === "pub") {
    return t("대중은 ★{publicScore}, 나는 ★{score}을 줬어요", { publicScore: compare.base.toFixed(1), score });
  }
  if (insight.id === "dir") {
    return t("{director} 감독의 영화 {count}편에 평균 ★{score}을 줬어요.", { director: name, count, score });
  }
  return t("{name} · 영화 {count}편에 평균 ★{score}을 줬어요.", { name, count, score });
}

function localizeRanking(rank: NonNullable<TasteCardDetail["rank"]>, t: Translator) {
  const liked = t(rank.liked[0].name);
  const watched = t(rank.watched[0].name);
  return {
    ...rank,
    criteria: { liked: t(rank.criteria.liked), watched: t(rank.criteria.watched) },
    foot: liked === watched
      ? t("가장 많이 본 {liked} 장르를 가장 좋아해요.", { liked })
      : t("가장 많이 본 장르는 {watched}, 가장 좋아한 장르는 {liked}예요.", { watched, liked }),
  };
}

function localizeDetail(insight: TasteCardDetail, t: Translator): TasteCardDetail {
  const { compare, id, totalFilmCount } = insight;
  const name = insightName(insight, t);
  let big = insight.big;
  if (id === "dir" || id === "miss") big = t("{count}편", { count: totalFilmCount });
  if (id === "rank") big = t("{rank}위", { rank: 1 });
  const topRating = insight.films[0]?.rating;
  if (id === "best" && topRating != null) big = "★ " + topRating.toFixed(1);
  return {
    ...insight,
    label: t(insight.label),
    name,
    big,
    sentence: describeInsight(insight, name, t),
    rank: insight.rank && localizeRanking(insight.rank, t),
    bars: insight.bars?.map(bar => ({ ...bar, label: t(bar.label) })),
    compare: compare && {
      ...compare,
      baseLabel: t(compare.baseLabel),
      valueLabel: id === "dec" ? name : t(compare.valueLabel),
    },
    stats: insight.stats.map(([label, value], index) => {
      if (id === "week" || (id === "theme" && index === 1)) {
        return [index === 0 ? t("평균 별점") : t("최고작"), value];
      }
      return [t(label), value];
    }),
  };
}

function previewCard(detail: TasteCardDetail, t: Translator): FigureCard {
  const { label, rank, films } = detail;
  if (rank) {
    const lines = rank.liked.slice(0, 3).map((row, index) => t("{rank}위 {genre}", { rank: index + 1, genre: t(row.name) }));
    return { label, title: t("좋아한 순"), lines };
  }
  if (detail.id === "best") {
    const lines = films.map(movie => movie.title);
    const remaining = detail.totalFilmCount - films.length;
    if (remaining > 0) lines.push(t("외 {remaining}편", { remaining }));
    return { label, title: detail.big + " · " + detail.name, lines };
  }
  const stats = detail.stats.map(([name, value]) => name + " " + value);
  return { label, title: detail.name, lines: [detail.big, ...stats].slice(0, 4) };
}

// Keep the original insight names for genre matching and only localize the rendered cards.
export function localizeTasteCards(hero: DiscoveryHero, locale: Locale, t: Translator) {
  if (locale === "ko") return hero;
  const insights = hero.insights?.map(insight => localizeDetail(insight, t));
  const cards = insights?.map(detail => previewCard(detail, t))
    ?? hero.cards.map(card => ({ ...card, label: t(card.label) }));
  return { cards, insights };
}
