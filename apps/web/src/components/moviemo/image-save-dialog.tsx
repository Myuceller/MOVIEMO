"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import type { ImageStyle } from "@/lib/canvas-image";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { Segmented } from "./segmented";
import { Modal } from "./ui";
import styles from "./image-save-dialog.module.css";

const styleOptions: { id: ImageStyle; label: string; note: string }[] = [
  { id: "white", label: defineMessage("흰색"), note: "4:5" },
  { id: "black", label: defineMessage("검정"), note: "4:5" },
  { id: "story", label: defineMessage("스토리"), note: "9:16" },
];

interface ImageSaveDialogProps {
  title: string;
  previewAlt: string;
  /** The saved file is named `<fileName>-<style>.png`. */
  fileName: string;
  /** Must be stable between renders: a new function redraws the preview. */
  createImage: (style: ImageStyle) => Promise<Blob>;
  onClose: () => void;
}

type Preview =
  | { status: "ready"; style: ImageStyle; url: string }
  | { status: "error"; style: ImageStyle; message: string };

export function ImageSaveDialog({ title, previewAlt, fileName, createImage, onClose }: ImageSaveDialogProps) {
  const { t } = useI18n();
  const [style, setStyle] = useState<ImageStyle>("white");
  const [preview, setPreview] = useState<Preview | null>(null);

  // The preview is the very file that gets saved.
  useEffect(() => {
    let isCurrent = true;
    let objectUrl: string | null = null;
    createImage(style)
      .then(blob => {
        if (!isCurrent) return;
        objectUrl = URL.createObjectURL(blob);
        setPreview({ status: "ready", style, url: objectUrl });
      })
      .catch((error: unknown) => {
        if (!isCurrent) return;
        const message = error instanceof Error ? error.message : t("이미지를 만들지 못했어요.");
        setPreview({ status: "error", style, message });
      });
    return () => {
      isCurrent = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [createImage, style, t]);

  const currentPreview = preview?.style === style ? preview : null;

  return (
    <Modal title={title} onClose={onClose}>
      <div className={styles.content}>
        <Segmented label={t("이미지 모양")} items={styleOptions.map(option => ({ ...option, label: t(option.label) }))} value={style} onChange={setStyle} />
        <div className={styles.preview}>
          {!currentPreview && <LoadingIndicator />}
          {currentPreview?.status === "error" && <p role="alert">{currentPreview.message}</p>}
          {/* A local blob cannot go through the Next.js image optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {currentPreview?.status === "ready" && <img src={currentPreview.url} alt={previewAlt} />}
        </div>
        {currentPreview?.status === "ready" && (
          <a className={styles.save} href={currentPreview.url} download={`${fileName}-${style}.png`}>
            <Download size={18} aria-hidden="true" />{t("이미지 저장")}
          </a>
        )}
      </div>
    </Modal>
  );
}
