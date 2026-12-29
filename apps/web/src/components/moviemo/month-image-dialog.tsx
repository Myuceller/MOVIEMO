"use client";

import { useI18n } from "@moviemo/i18n/client";
import { formatMonth } from "./date-labels";
import { useCallback } from "react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import type { ImageStyle } from "@/lib/canvas-image";
import { createMonthImage } from "@/lib/month-image";
import type { MonthSummary } from "@/lib/month-summary";
import { ImageSaveDialog } from "./image-save-dialog";

interface MonthImageDialogProps {
  summary: MonthSummary;
  movies: ArchiveMovie[];
  userName: string;
  onClose: () => void;
}

export function MonthImageDialog({ summary, movies, userName, onClose }: MonthImageDialogProps) {
  const { locale, t } = useI18n();
  const createImage = useCallback(
    (style: ImageStyle) => createMonthImage({ summary, movies, userName, style }),
    [summary, movies, userName],
  );
  const month = `${summary.year}-${String(summary.monthNumber).padStart(2, "0")}`;

  return (
    <ImageSaveDialog
      title={t("{month}월 달력 저장", { month: formatMonth(summary.monthNumber, locale) })}
      previewAlt={t("{month}월 관람 달력 미리보기", { month: formatMonth(summary.monthNumber, locale) })}
      fileName={`Moviemo-${month}`}
      createImage={createImage}
      onClose={onClose}
    />
  );
}
