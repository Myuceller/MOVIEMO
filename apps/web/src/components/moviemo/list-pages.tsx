"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { getListPage } from "@/lib/list-pagination";
import styles from "./list-discovery.module.css";

interface ListPagesProps<T> {
  items: T[];
  label: string;
  unit: "개" | "편";
  page: number;
  onPageChange: (page: number) => void;
  children: (pageItems: T[]) => ReactNode;
}

export function ListPages<T>({ items, label, unit, page, onPageChange, children }: ListPagesProps<T>) {
  const { currentPage, totalPages, start, pageItems, pageNumbers } = getListPage(items, page);
  const pageSummary = useRef<HTMLDivElement>(null);

  function changePage(next: number) {
    onPageChange(next);
    pageSummary.current?.focus({ preventScroll: true });
    pageSummary.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }

  if (totalPages === 1) return children(pageItems);
  return (
    <>
      <div className={styles.pageSummary} tabIndex={-1} ref={pageSummary}>
        <span aria-live="polite" aria-atomic="true">
          전체 {items.length}{unit} 중 <strong>{start + 1}–{start + pageItems.length}{unit}</strong>
        </span>
        <select aria-label={label + " 페이지 바로가기"} value={currentPage}
          onChange={event => changePage(Number(event.target.value))}>
          {Array.from({ length: totalPages }, (_, index) => (
            <option key={index} value={index + 1}>{index + 1} / {totalPages} 페이지</option>
          ))}
        </select>
      </div>
      {children(pageItems)}
      <nav className={styles.pagination} aria-label={label + " 페이지"}>
        <button type="button" aria-label="이전 페이지" disabled={currentPage === 1}
          onClick={() => changePage(currentPage - 1)}>
          <ChevronLeft size={21} />
        </button>
        {pageNumbers.map(number => (
          <button type="button" key={number} aria-label={number + "페이지"}
            aria-current={number === currentPage ? "page" : undefined} onClick={() => changePage(number)}>
            {number}
          </button>
        ))}
        <button type="button" aria-label="다음 페이지" disabled={currentPage === totalPages}
          onClick={() => changePage(currentPage + 1)}>
          <ChevronRight size={21} />
        </button>
      </nav>
    </>
  );
}
