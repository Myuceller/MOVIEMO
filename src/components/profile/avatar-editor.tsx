"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera } from "lucide-react";
import posthog from "posthog-js";
import type { OwnProfile } from "@/types/social";
import { notifyProfileUpdated, uploadProfileAvatar, deleteProfileAvatar } from "@/lib/api/profile";
import { UserAvatar } from "./user-avatar";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "./social-settings.module.css";

export function AvatarEditor({ profile }: { profile: OwnProfile }) {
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
    if (pending.current) {
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setSavingAvatar(true);
    setError("");
    setNotice("");
    if (file) {
      setPreview(URL.createObjectURL(file));
    }
    try {
      const result = file
        ? await uploadProfileAvatar(profile.id, controller.signal, file)
        : await deleteProfileAvatar(profile.id, controller.signal);
      posthog.capture("profile_avatar_updated", { action: file ? "uploaded" : "removed" });
      if (!controller.signal.aborted) {
        notifyProfileUpdated(result);
        setNotice(file ? "프로필 사진을 바꿨어요." : "기본 아이콘으로 바꿨어요.");
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : "사진을 저장하지 못했습니다.");
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) {
        setSavingAvatar(false);
        setPreview(null);
      }
    }
  }
  function handlePhotoSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError("3MB 이하의 사진을 선택해 주세요.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("JPG, PNG, WebP 사진을 선택해 주세요.");
      return;
    }
    void saveProfileAvatar(file);
  }
  return (
    <div className={styles.avatarEditor}>
      <div className={styles.avatarRow}>
        <UserAvatar
          userId={profile.id}
          name={profile.displayName}
          size="large"
          imageUrl={preview ?? profile.avatarUrl}
          titleId={profile.equippedTitle}
        />
        <div>
          <div className={styles.photoActions}>
            <button type="button" onClick={() => input.current?.click()} disabled={isSavingAvatar}>
              {isSavingAvatar ? <LoadingIndicator size="small" label="저장 중…" /> : <><Camera size={16} aria-hidden="true" />사진 변경</>}
            </button>
            {profile.avatarUrl && (
              <button
                type="button"
                onClick={() => void saveProfileAvatar(null)}
                disabled={isSavingAvatar}
              >
                사진 삭제
              </button>
            )}
          </div>
          <small>JPG, PNG, WebP · 최대 3MB</small>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={handlePhotoSelect}
        disabled={isSavingAvatar}
        aria-label="프로필 사진 선택"
      />
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.success}>
          {notice}
        </p>
      )}
    </div>
  );
}
