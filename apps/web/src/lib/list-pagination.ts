export const LIST_PAGE_SIZE = 12;

export function getListPage<T>(items: readonly T[], page: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / LIST_PAGE_SIZE));
  const currentPage = Math.min(Math.max(page, 1), totalPages);
  const start = (currentPage - 1) * LIST_PAGE_SIZE;
  const pageItems = items.slice(start, start + LIST_PAGE_SIZE);
  return { currentPage, totalPages, start, pageItems };
}

export function getWatchedPercent(watched: number, total: number) {
  if (total <= 0 || watched <= 0) return 0;
  if (watched >= total) return 100;
  // 반올림으로 미완주 목록에 100%가 표시되지 않도록 한다.
  return Math.min(99, Math.max(1, Math.round(watched * 100 / total)));
}
