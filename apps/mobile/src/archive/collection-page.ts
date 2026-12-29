import type { ArchiveLog } from "@moviemo/types";
import type { collectionRows, SortOrder } from "./model";

export type CollectionItem = ReturnType<typeof collectionRows>[number];

export function countRecordedMovies(logs: readonly ArchiveLog[]) {
  return new Set(logs.map(log => log.movieId)).size;
}

export function collectionPage(items: CollectionItem[], order: SortOrder, page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const start = (currentPage - 1) * pageSize;
  const firstPage = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const pageNumbers = Array.from({ length: Math.min(5, totalPages) }, (_, index) => firstPage + index);
  const grouped = order === "watched" || order === "recorded";
  const rows = items.slice(start, start + pageSize).map(item => {
    const day = order === "recorded" ? item.log?.createdAt.slice(0, 10) : item.log?.watchedOn;
    const month = day?.slice(0, 7) ?? "";
    return { ...item, day, month };
  });
  const monthCounts = new Map<string, number>();
  if (grouped) {
    for (const { month } of rows) monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1);
  }

  return {
    currentPage, totalPages, pageNumbers, start,
    rows: rows.map((row, index) => {
      const showHeading = grouped && rows[index - 1]?.month !== row.month;
      const monthLabel = row.month ? row.month.slice(0, 4) + "년 " + Number(row.month.slice(5)) + "월" : "관람일 미정";
      return {
        ...row,
        heading: showHeading ? { title: monthLabel, count: monthCounts.get(row.month) } : undefined,
      };
    }),
  };
}

export type CollectionPageRow = ReturnType<typeof collectionPage>["rows"][number];
