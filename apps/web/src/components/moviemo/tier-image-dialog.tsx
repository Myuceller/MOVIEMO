"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useCallback } from "react";
import type { ImageStyle } from "@/lib/canvas-image";
import { createTierImage } from "@/lib/tier-image";
import type { TierListContent } from "@/types/tier-list";
import { ImageSaveDialog } from "./image-save-dialog";

interface TierImageDialogProps {
  content: TierListContent;
  userName: string;
  onClose: () => void;
}

export function TierImageDialog({ content, userName, onClose }: TierImageDialogProps) {
  const { t } = useI18n();
  const createImage = useCallback(
    (style: ImageStyle) => createTierImage({ content, userName, style }),
    [content, userName],
  );

  return (
    <ImageSaveDialog
      title={t("티어표 저장")}
      previewAlt={t("{title} 미리보기", { title: content.title })}
      fileName="Moviemo-tier-list"
      createImage={createImage}
      onClose={onClose}
    />
  );
}
