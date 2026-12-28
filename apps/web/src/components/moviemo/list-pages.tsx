"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { getListPage } from "@/lib/list-pagination";
import { Modal } from "./ui";
import styles from "./list-discovery.module.css";

interface ListPagesProps<T> {
  items: T[];
  label: string;
  unit: "개" | "편";
  page: number;
  onPageChange: (page: number) => void;
  children: (pageItems: T[]) => ReactNode;
}

interface PageControlsProps {
  label: string;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

interface PageJumpProps {
  totalPages: number;
  onClose: () => void;
  onJump: (page: number) => void;
}

function PageJump({ totalPages, onClose, onJump }: PageJumpProps) {
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState("");
  const page = Number(draft);
  const isValid = /^\d+$/.test(draft) && page >= 1 && page <= totalPages;
  const showError = draft !== "" && !isValid;

  function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isValid) onJump(page);
  }

  return (
    <Modal title="페이지 이동" initialFocusRef={input} onClose={onClose}>
      <form className={styles.pageJump} onSubmit={submitPage}>
        <input
          ref={input}
          aria-label="이동할 페이지 번호"
          aria-invalid={showError}
          placeholder={`1–${totalPages}`}
          inputMode="numeric"
          enterKeyHint="go"
          autoComplete="off"
          value={draft}
          onChange={event => setDraft(event.target.value)}
        />
        <button type="submit" disabled={!isValid}>이동</button>
        {showError && <p role="alert">1부터 {totalPages}까지의 정수를 입력해 주세요.</p>}
      </form>
    </Modal>
  );
}

function PageControls({ label, currentPage, totalPages, onPageChange }: PageControlsProps) {
  const [isJumpOpen, setJumpOpen] = useState(false);

  function jumpToPage(page: number) {
    setJumpOpen(false);
    if (page !== currentPage) onPageChange(page);
  }

  return (
    <>
      <nav className={styles.pagination} aria-label={label}>
        <button type="button" aria-label="이전 페이지" disabled={currentPage === 1}
          onClick={() => onPageChange(currentPage - 1)}>
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.pagePosition}
          aria-label={`전체 ${totalPages}페이지 중 ${currentPage}페이지, 페이지 이동`}
          aria-haspopup="dialog"
          title="페이지 번호 입력"
          onClick={() => setJumpOpen(true)}
        >
          <strong>{currentPage}</strong> / {totalPages}
        </button>
        <button type="button" aria-label="다음 페이지" disabled={currentPage === totalPages}
          onClick={() => onPageChange(currentPage + 1)}>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </nav>
      {isJumpOpen && (
        <PageJump totalPages={totalPages} onClose={() => setJumpOpen(false)} onJump={jumpToPage} />
      )}
    </>
  );
}

export function ListPages<T>({ items, label, unit, page, onPageChange, children }: ListPagesProps<T>) {
  const { currentPage, totalPages, start, pageItems } = getListPage(items, page);
  const pageSummary = useRef<HTMLDivElement>(null);

  function changePageFromBottom(next: number) {
    onPageChange(next);
    // 페이지 이동 창이 닫히고 새 목록이 그려지면 상단으로 초점을 옮긴다.
    requestAnimationFrame(() => {
      pageSummary.current?.focus({ preventScroll: true });
      pageSummary.current?.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }

  if (totalPages === 1) return children(pageItems);
  return (
    <>
      <div className={styles.pageSummary} tabIndex={-1} ref={pageSummary}>
        <span className={styles.pageRange} aria-live="polite" aria-atomic="true">
          <strong>{start + 1}–{start + pageItems.length}{unit}</strong>
          <span>총 {items.length}{unit}</span>
        </span>
        <PageControls
          label={label + " 페이지 바로가기"}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={onPageChange}
        />
      </div>
      {children(pageItems)}
      <PageControls
        label={label + " 페이지"}
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={changePageFromBottom}
      />
    </>
  );
}
