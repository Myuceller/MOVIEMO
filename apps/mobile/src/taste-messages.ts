import type { TasteInsight } from "@moviemo/domain/taste-insights";
import { getTranslator, type Locale, type Translator } from "@moviemo/i18n";

function getInsightName(insight: TasteInsight, t: Translator) {
  switch (insight.id) {
    case "dir":
    case "pub":
      return insight.name;
    case "best":
      return t("{count}편", { count: insight.films.length });
    case "dec": {
      const year = insight.films[0]?.movie.year;
      return year ? t("{decade}년대", { decade: Math.floor(year / 10) * 10 }) : insight.name;
    }
    case "run":
      return t(insight.compare?.valueLabel ?? insight.name);
    default:
      return t(insight.name);
  }
}

function getInsightSummary(insight: TasteInsight, name: string, t: Translator) {
  const { compare, films } = insight;
  const count = films.length;
  if (insight.id === "best") {
    return t("가장 높은 별점을 받은 영화는 {count}편이에요.", { count });
  }
  if (insight.id === "theme") {
    return t("{category}에 가장 후하게 점수를 줬어요.", { category: name });
  }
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

// 장르명은 기록 조회에도 쓰인다. 정렬과 필터에는 원래 이름을 유지하고 카드에 보이는 값만 만든다.
export function localizeTasteInsight(insight: TasteInsight, locale: Locale): TasteInsight {
  if (locale === "ko") return insight;
  const t = getTranslator(locale);
  const { compare, id } = insight;
  const name = getInsightName(insight, t);
  let big = insight.big;
  if (id === "rank") big = t("1위");
  if (id === "dir" || id === "miss") big = t("{count}편", { count: insight.films.length });
  if (id === "best") big = "★ " + insight.films[0]?.log.rating?.toFixed(1);

  return {
    ...insight,
    label: t(insight.label),
    name,
    big,
    sentence: getInsightSummary(insight, name, t),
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
