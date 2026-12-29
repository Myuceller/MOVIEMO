import { getTranslator, type Locale } from "@moviemo/i18n";
import { getRegionName } from "@moviemo/i18n/region";
import type { TasteInsight } from "@moviemo/domain/taste-insights";
import type { ArchiveLog, DiscoveryList, DiscoveryOverview, Movie } from "@moviemo/types";

export function getCatalogReleaseLabel(region: string, locale: Locale) {
  const t = getTranslator(locale);
  if (region === "auto") return t("내 지역 공개작");
  if (region === "KR") return t("국내 공개작");
  return t("{region} 공개작", { region: getRegionName(region, locale) });
}

// 이달의 관람 횟수는 재관람을 포함하고, 포스터는 영화마다 이번 달 마지막 입력 한 장만 쓴다.
export function monthlyPreview(logs: ArchiveLog[], catalog: Movie[], month: string) {
  const latest = new Map<string, ArchiveLog>();
  let count = 0;
  for (const log of logs) {
    if (!log.watchedOn.startsWith(month)) continue;
    count++;
    const previous = latest.get(log.movieId);
    if (!previous || previous.createdAt <= log.createdAt) latest.set(log.movieId, log);
  }
  const movies = new Map(catalog.map(movie => [movie.id, movie]));
  const posters = [...latest.values()]
    .sort((left, right) => right.watchedOn.localeCompare(left.watchedOn))
    .flatMap(log => movies.get(log.movieId) ?? [])
    .slice(0, 4);
  return { count, posters };
}

// 웹 피규어의 짧은 카드에는 수치 위주로, 전체 설명은 상세 화면에 표시한다.
export function figureCard(insight: TasteInsight, locale: Locale = "ko") {
  const t = getTranslator(locale);
  if (insight.rank) {
    const lines = insight.rank.liked.slice(0, 3).map((genre, index) => t("{rank}위 {genre}", { rank: index + 1, genre: t(genre.name) }));
    return { title: t("좋아한 순"), lines };
  }
  if (insight.id === "best") {
    const lines = insight.films.slice(0, 3).map(({ movie }) => movie.title);
    const remaining = insight.films.length - lines.length;
    if (remaining > 0) lines.push(t("외 {remaining}편", { remaining }));
    return { title: `${insight.big} · ${insight.name}`, lines };
  }
  const stats = insight.stats.map(([label, value]) => `${label} ${value}`);
  return { title: insight.name, lines: [insight.big, ...stats].slice(0, 4) };
}

export function listPreview(overview: DiscoveryOverview) {
  const choices = [...overview.recommended, ...overview.curated, ...overview.members];
  const director = choices.find(list => list.kind === "director");
  const selected = new Map<string, DiscoveryList>();
  for (const list of [choices[0], director, overview.members[0], ...choices]) {
    if (list) selected.set(list.id, list);
    if (selected.size === 3) break;
  }
  return [...selected.values()];
}

export function watchedPercent(watched: number, total: number) {
  if (total <= 0 || watched <= 0) return 0;
  if (watched >= total) return 100;
  // 1편 남았을 때 반올림으로 완주 표시가 나오지 않게 한다.
  return Math.min(99, Math.max(1, Math.round(watched * 100 / total)));
}
