import type { Locale, Translator } from "@moviemo/i18n";
import type { DiscoveryList, DiscoverySourceItem } from "@/types/list-discovery";

type ListHeading = Pick<DiscoveryList, "kind" | "title" | "id" | "award">;

export function getListTitle(list: ListHeading, t: Translator) {
  if (list.kind === "member") return list.title;
  if (list.award && list.id !== list.award.primaryId) {
    const category = list.award.categories.find(item => item.id === list.id);
    if (category) return t(list.award.name) + " " + t(category.label);
  }
  return t(list.title);
}

type ListSummary = ListHeading & { description: string; items: DiscoverySourceItem[] };

export function getListDescription(list: ListSummary, locale: Locale, t: Translator) {
  const count = t("{count}편", { count: list.items.length });
  const summary = list.description ? t(list.description) : t("수상작");
  const examples = list.items.slice(0, 3).map(({ movie }) =>
    locale === "en" && movie.originalTitle ? movie.originalTitle : movie.title,
  );
  return `${getListTitle(list, t)} · ${count} — ${summary} ${examples.join(", ")}`;
}
