"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera } from "lucide-react";
import { GroupPhoto } from "./group-photo";
import styles from "./groups-panel.module.css";

export function GroupPhotoPicker({ userId, groupId, hasPhoto, hasPersonalPhoto, revision, isSaving, onChoose, onReset, onPreparingChange, compact = false }: {
  userId: string;
  groupId?: string;
  hasPhoto: boolean;
  hasPersonalPhoto?: boolean;
  revision?: number;
  isSaving: boolean;
  onChoose: (encodedPhoto: string | null) => boolean | Promise<boolean>;
  onReset?: () => Promise<boolean>;
  onPreparingChange?: (isPreparing: boolean) => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  async function handlePhotoSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024) {
      setError(t("JPG, PNG, WebP 사진을 3MB 이하로 선택해 주세요."));
      return;
    }
    setError("");
    onPreparingChange?.(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let index = 0; index < bytes.length; index += 8192) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
      }
      const encodedPhoto = btoa(binary);
      const selectedPreview = URL.createObjectURL(file);
      setPreviewUrl(selectedPreview);
      const saved = await onChoose(encodedPhoto);
      if (!saved) setPreviewUrl(null);
    } catch {
      setError(t("사진을 읽지 못했어요. 다시 선택해 주세요."));
    } finally {
      onPreparingChange?.(false);
    }
  }

  async function handleReset() {
    setError("");
    const saved = onReset ? await onReset() : await onChoose(null);
    if (saved) setPreviewUrl(null);
  }

  if (compact) {
    return (
      <>
        <div className={styles.photoEditor}>
          <button
            type="button"
            className={styles.photoEditTrigger}
            disabled={isSaving}
            aria-label={t("나에게 보이는 그룹 사진 변경")}
            title={t("나에게 보이는 그룹 사진 변경")}
            onClick={() => inputRef.current?.click()}
          >
            <GroupPhoto userId={userId} groupId={groupId} hasPhoto={hasPhoto} revision={revision} previewUrl={previewUrl} />
            <span className={styles.photoCamera} aria-hidden="true"><Camera size={14} /></span>
          </button>
          {(previewUrl || hasPersonalPhoto) && <button type="button" className={styles.photoReset}
            disabled={isSaving} onClick={() => void handleReset()}>{t("기본 사진")}</button>}
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handlePhotoSelection} />
        </div>
        {error && <p role="alert" className={styles.photoError}>{error}</p>}
      </>
    );
  }

  return <div className={styles.photoPicker}>
    <GroupPhoto userId={userId} groupId={groupId} hasPhoto={hasPhoto} revision={revision} previewUrl={previewUrl} />
    <div className={styles.photoPickerBody}>
      <div className={styles.photoActions}>
        <button type="button" disabled={isSaving} onClick={() => inputRef.current?.click()}>
          <Camera size={15} aria-hidden="true" /> {groupId ? t("내 사진 변경") : t("사진 선택")}
        </button>
        {(previewUrl || hasPersonalPhoto) && <button type="button" disabled={isSaving} onClick={() => void handleReset()}>
          {groupId ? t("기본 사진으로") : t("선택 취소")}
        </button>}
      </div>
      <small>{groupId ? t("변경한 사진은 나에게만 보여요.") : t("그룹의 기본 사진이에요. 나중에 각자 바꿔 볼 수 있어요.")}</small>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={handlePhotoSelection} />
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
  </div>;
}
