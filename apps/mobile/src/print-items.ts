import { personalTiers, ratingToTier } from "@moviemo/domain";
import type { ArchiveThemeKey, PersonalArchive } from "@moviemo/types";
import { collectionRows } from "./archive/model";

export type Edition = "rating" | "tier";
export type PrintTheme = ArchiveThemeKey | "overall";

export const rowsPerPage = 8;
export const printRowHeight = 76;
const reservedPaperSpace = 240;
const maximumPaperWidth = 380;
// 인쇄용 뷰를 원본 해상도로 그린다. RGBA 버퍼 하나를 약 40MB 이내로 유지한다.
const maximumRasterPixels = 10_000_000;
const maximumHeightPx = 16_000;

export function canCapturePaper(width: number, height: number, pixelRatio: number) {
  const widthPx = Math.ceil(width * pixelRatio);
  const heightPx = Math.ceil(height * pixelRatio);
  return widthPx > 0 && heightPx > 0 && heightPx <= maximumHeightPx && widthPx * heightPx <= maximumRasterPixels;
}

export function printLayout(movieCount: number, availableWidth: number, pixelRatio: number) {
  const paperWidth = Math.min(availableWidth, maximumPaperWidth);
  const fullHeight = reservedPaperSpace + printRowHeight * movieCount;
  return { paperWidth, fitsOneSheet: canCapturePaper(paperWidth, fullHeight, pixelRatio) };
}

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

export function printPage(items: PrintItem[], requestedPage: number, format: "pages" | "single" = "pages") {
  if (format === "single") return { page: 1, count: 1, offset: 0, rows: items };
  const count = Math.max(1, Math.ceil(items.length / rowsPerPage));
  const page = Math.min(Math.max(1, requestedPage), count);
  const offset = (page - 1) * rowsPerPage;
  return { page, count, offset, rows: items.slice(offset, offset + rowsPerPage) };
}
