"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import type { ArchiveMovie } from "@/lib/archive-movies";
import { createMonthImage, type MonthImageStyle } from "@/lib/month-image";
import type { MonthSummary } from "@/lib/month-summary";
import { getTodayInSeoul } from "@/lib/scene-model";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Segmented } from "./segmented";
import { Modal } from "./ui";
import styles from "./month-image-dialog.module.css";

const styleOptions: { id: MonthImageStyle; label: string; note: string }[] = [
  { id: "white", label: "흰색", note: "4:5" },
  { id: "black", label: "검정", note: "4:5" },
  { id: "story", label: "스토리", note: "9:16" },
];

interface MonthImageDialogProps {
  summary: MonthSummary;
  movies: ArchiveMovie[];
  userName: string;
  onClose: () => void;
}

type Preview =
  | { status: "ready"; style: MonthImageStyle; url: string }
  | { status: "error"; style: MonthImageStyle; message: string };

export function MonthImageDialog({ summary, movies, userName, onClose }: MonthImageDialogProps) {
  const [style, setStyle] = useState<MonthImageStyle>("white");
  const [preview, setPreview] = useState<Preview | null>(null);
  const month = `${summary.year}-${String(summary.monthNumber).padStart(2, "0")}`;

  // The preview is the very file that gets saved.
  useEffect(() => {
    let isCurrent = true;
    let objectUrl: string | null = null;
    createMonthImage({ summary, movies, userName, style, isCurrentMonth: getTodayInSeoul().startsWith(month) })
      .then(blob => {
        if (!isCurrent) return;
        objectUrl = URL.createObjectURL(blob);
        setPreview({ status: "ready", style, url: objectUrl });
      })
      .catch((error: unknown) => {
        if (!isCurrent) return;
        const message = error instanceof Error ? error.message : "이미지를 만들지 못했어요.";
        setPreview({ status: "error", style, message });
      });
    return () => {
      isCurrent = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [summary, movies, userName, style, month]);

  const currentPreview = preview?.style === style ? preview : null;

  return (
    <Modal title={`${summary.monthNumber}월 달력 저장`} onClose={onClose}>
      <div className={styles.content}>
        <Segmented label="이미지 모양" items={styleOptions} value={style} onChange={setStyle} />
        <div className={styles.preview}>
          {!currentPreview && <LoadingIndicator />}
          {currentPreview?.status === "error" && <p role="alert">{currentPreview.message}</p>}
          {/* A local blob cannot go through the Next.js image optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {currentPreview?.status === "ready" && <img src={currentPreview.url} alt={`${summary.monthNumber}월 관람 달력 미리보기`} />}
        </div>
        {currentPreview?.status === "ready" && (
          <a className={styles.save} href={currentPreview.url} download={`Moviemo-${month}-${style}.png`}>
            <Download size={18} aria-hidden="true" />이미지 저장
          </a>
        )}
      </div>
    </Modal>
  );
}
