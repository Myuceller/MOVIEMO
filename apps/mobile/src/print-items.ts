import { personalTiers, ratingToTier } from "@moviemo/domain";
import type { ArchiveThemeKey, PersonalArchive } from "@moviemo/types";
import { collectionRows } from "./archive/model";

export type Edition = "rating" | "tier";
export type PrintTheme = ArchiveThemeKey | "overall";

// 포스터가 담긴 캡처가 기기의 최대 이미지 높이를 넘지 않게 나눈다.
const rowsPerPage = 8;

export function printItems(archive: PersonalArchive, edition: Edition, theme: PrintTheme) {
  const items = collectionRows(archive, "recorded", false).flatMap(({ movie, log }) => {
    if (!log) return [];
    const score = edition === "tier" || theme === "overall" ? log.rating : log.themes[theme];
    const assignedTier = edition === "tier" && log.tier;
    if (score == null && !assignedTier) return [];
    const tier = log.tier ?? ratingToTier(log.rating);
    return [{ movie, watchedOn: log.watchedOn, tier, score: score ?? null }];
  });
  return items.sort((first, second) => {
    if (edition === "tier" && first.tier !== second.tier) {
      return personalTiers.indexOf(first.tier) - personalTiers.indexOf(second.tier);
    }
    const byScore = (second.score ?? -1) - (first.score ?? -1);
    return byScore || first.movie.title.localeCompare(second.movie.title);
  });
}

export type PrintItem = ReturnType<typeof printItems>[number];

export function printPage(items: PrintItem[], requestedPage: number) {
  const count = Math.max(1, Math.ceil(items.length / rowsPerPage));
  const page = Math.min(Math.max(1, requestedPage), count);
  const offset = (page - 1) * rowsPerPage;
  return { page, count, offset, rows: items.slice(offset, offset + rowsPerPage) };
}
