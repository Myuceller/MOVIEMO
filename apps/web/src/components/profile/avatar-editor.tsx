"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, Trophy } from "lucide-react";
import { findAchievement } from "@/lib/achievements";
import type { OwnProfile } from "@moviemo/types";
import { notifyProfileUpdated, uploadProfileAvatar, deleteProfileAvatar } from "@/lib/api/profile";
import { UserAvatar } from "./user-avatar";
import { AvatarEditorSkeleton } from "./avatar-editor-skeleton";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "./social-settings.module.css";

interface AvatarEditorProps {
  profile?: OwnProfile;
  email?: string;
  disabled: boolean;
  onSavingChange: (saving: boolean) => void;
}

export function AvatarEditor({ profile, email, disabled, onSavingChange }: AvatarEditorProps) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [isSavingAvatar, setSavingAvatar] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(
    () => () => {
      if (preview) {
        URL.revokeObjectURL(preview);
      }
    },
    [preview],
  );
  async function saveProfileAvatar(file: File | null) {
    if (!profile || pending.current || disabled) {
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setSavingAvatar(true);
    onSavingChange(true);
    setError("");
    setNotice("");
    if (file) {
      setPreview(URL.createObjectURL(file));
    }
    try {
      const result = file
        ? await uploadProfileAvatar(profile.id, controller.signal, file)
        : await deleteProfileAvatar(profile.id, controller.signal);
      if (!controller.signal.aborted) {
        notifyProfileUpdated(result);
        setNotice(file ? t("프로필 사진을 바꿨어요.") : t("기본 아이콘으로 바꿨어요."));
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : t("사진을 저장하지 못했습니다."));
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) {
        setSavingAvatar(false);
        onSavingChange(false);
        setPreview(null);
      }
    }
  }

  function confirmPhotoDeletion() {
    if (window.confirm(t("프로필 사진을 삭제하고 기본 아이콘으로 바꿀까요?"))) {
      void saveProfileAvatar(null);
    }
  }

  function handlePhotoSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setNotice("");
    if (file.size > 3 * 1024 * 1024) {
      setError(t("3MB 이하의 사진을 선택해 주세요."));
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError(t("JPG, PNG, WebP 사진을 선택해 주세요."));
      return;
    }
    void saveProfileAvatar(file);
  }
  if (!profile) return <AvatarEditorSkeleton email={email} />;

  return (
    <div className={styles.avatarEditor}>
      <UserAvatar
        userId={profile.id}
        name={profile.displayName}
        size="preview"
        showGlow={false}
        imageUrl={preview ?? profile.avatarUrl}
        titleId={profile.equippedTitle}
      />
      <div className={styles.identity}>
        <div className={styles.nameRow}>
          <strong>{profile.displayName}</strong>
          <span><Trophy size={13} aria-hidden="true" />{findAchievement(profile.equippedTitle).title}</span>
        </div>
        <p className={styles.email}>{email || t("연결된 이메일 없음")}</p>
        <div className={styles.photoActions}>
          <button type="button" onClick={() => input.current?.click()} disabled={disabled}>
            {isSavingAvatar ? <LoadingIndicator size="small" label={t("저장 중…")} /> : (
              <><Camera size={15} aria-hidden="true" />{t("사진 변경")}</>
            )}
          </button>
          {profile.avatarUrl && (
            <button type="button" onClick={confirmPhotoDeletion} disabled={disabled}>
              {t("사진 삭제")}
            </button>
          )}
          <small>{t("JPG, PNG, WebP · 최대 3MB")}</small>
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
          onChange={handlePhotoSelect} disabled={disabled} aria-label={t("프로필 사진 선택")} />
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && <p role="status" className={styles.success}>{notice}</p>}
      </div>
    </div>
  );
}
