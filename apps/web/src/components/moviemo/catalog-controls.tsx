"use client";

import { useI18n } from "@moviemo/i18n/client";
import type { MovieListResponse } from "@/types/movie";
import shimmer from "@/components/ui/content-skeleton.module.css";
import styles from "./moviemo.module.css";
import { Segmented } from "./segmented";

export type LibraryMode = "tmdb" | "sample";
type CatalogResult = null | { status: "error"; message: string } | { status: "success"; data: MovieListResponse };

export function CatalogMode({ mode, onChange }: { mode: LibraryMode; onChange: (mode: LibraryMode) => void }) {
  const { t } = useI18n();
  return <div className={styles.catalogMode}>
    <Segmented label={t("영화 목록 종류")} items={[{ id: "tmdb", label: t("영화 검색") }, { id: "sample", label: t("예시 영화") }]} value={mode} onChange={onChange} />
  </div>;
}

export function CatalogFeedback({ result, onRetry, onDemo }: { result: CatalogResult; onRetry: () => void; onDemo: () => void }) {
  const { t } = useI18n();
  if (!result) {
    return (
      <div className={styles.pickerList} role="status" aria-label={t("영화를 불러오고 있어요")}>
        {Array.from({ length: 10 }, (_, index) => (
          <button type="button" key={index} disabled aria-hidden="true">
            <i className={`${styles.pickerPoster} ${shimmer.block}`} />
            <span>
              <strong className={shimmer.block} />
              <small className={shimmer.block} />
            </span>
          </button>
        ))}
      </div>
    );
  }
  if (result.status === "success") return null;
  return <div className={styles.catalogFeedback} role="alert">
    <strong>{t("영화를 불러올 수 없어요.")}</strong>
    <p>{result.message}</p>
    <div className={styles.buttonRow}>
      <button className={styles.blackButton} onClick={onRetry}>{t("다시 시도")}</button>
      <button className={styles.outlineButton} onClick={onDemo}>{t("예시 영화 보기")}</button>
    </div>
  </div>;
}

export function CatalogPagination({ totalPages, page, onChange, label }: {
  totalPages: number;
  page: number;
  onChange: (page: number) => void;
  label?: string;
}) {
  const { t } = useI18n();
  if (totalPages <= 1) return null;
  return <nav className={styles.catalogPagination} aria-label={label ?? t("영화 목록 페이지")}>
    <button type="button" className={styles.outlineButton} disabled={page <= 1} onClick={() => onChange(page - 1)}>{t("이전 페이지")}</button>
    <span className={styles.pageCounter} aria-live="polite" aria-atomic="true">
      <span aria-hidden="true">{totalPages} / {totalPages}</span>
      <span>{page} / {totalPages}</span>
    </span>
    <button type="button" className={styles.outlineButton} disabled={page >= totalPages} onClick={() => onChange(page + 1)}>{t("다음 페이지")}</button>
  </nav>;
}
