"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { requestSocial } from "@/lib/api/social";
import { notifyProfileUpdated } from "@/lib/api/profile";
import { buildProfileChanges } from "@/lib/profile-settings";
import type { CollectionVisibility, OwnProfile } from "@moviemo/types";
import { AvatarEditor } from "./avatar-editor";
import skeleton from "@/components/ui/content-skeleton.module.css";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "./social-settings.module.css";

export function SocialSettings({
  profile,
  error,
  loading,
  onRetry,
  children,
}: {
  profile?: OwnProfile;
  error?: string;
  loading: boolean;
  onRetry: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      {loading && (
        <div className={styles.avatarEditor} role="status" aria-busy="true">
          <span className="sr-only">프로필 설정을 불러오는 중</span>
          <div className={styles.avatarRow} aria-hidden="true">
            <span className={`${skeleton.block} ${styles.pendingAvatar}`} />
            <span className={`${skeleton.block} ${styles.pendingPhotoAction}`} />
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}{" "}
          <button type="button" onClick={onRetry}>
            다시 시도
          </button>
        </p>
      )}
      {profile && <AvatarEditor key={`avatar-${profile.id}`} profile={profile} />}
      {children}
      {loading && (
        <div className={`${styles.form} ${styles.pendingForm}`} aria-hidden="true">
          <span className={skeleton.block} />
          <span className={skeleton.block} />
          <span className={skeleton.block} />
        </div>
      )}
      {profile && <ProfileForm key={profile.id} userId={profile.id} profile={profile} />}
    </>
  );
}

function ProfileForm({ userId, profile }: { userId: string; profile: OwnProfile }) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [collectionVisibility, setCollectionVisibility] = useState(profile.collectionVisibility);
  const [savedProfile, setSavedProfile] = useState(profile);
  const changes = buildProfileChanges(savedProfile, { displayName, collectionVisibility });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef<AbortController | null>(null);
  const visibilityDescriptions: Record<CollectionVisibility, string> = {
    private: "내 별점과 리뷰를 나만 볼 수 있어요.",
    friends: "수락한 친구가 내 별점과 리뷰를 볼 수 있어요.",
    public: "로그인하지 않은 사람도 지금까지 남긴 별점과 리뷰, 앞으로 남길 기록을 볼 수 있어요.",
  };
  useEffect(() => () => pending.current?.abort(), []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !displayName.trim() || !changes) {
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await requestSocial<OwnProfile>(
        userId,
        "",
        { method: "PATCH", body: changes },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setDisplayName(result.displayName);
        setCollectionVisibility(result.collectionVisibility);
        setSavedProfile(result);
        setNotice("저장했어요.");
        notifyProfileUpdated(result);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : "설정을 저장하지 못했습니다.");
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
      }
    }
  }
  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.name}>
        공개 닉네임
        <input
          name="displayName"
          autoComplete="nickname"
          value={displayName}
          required
          maxLength={30}
          disabled={busy}
          onChange={(event) => {
            setDisplayName(event.target.value);
            setNotice("");
          }}
        />
      </label>
      <fieldset className={styles.sharing} disabled={busy}>
        <legend>컬렉션 공개 범위</legend>
        <p className={styles.visibilityIntro}>별점과 리뷰의 공개 범위예요. 영화 리스트와 티어표는 각각 공개 범위를 설정해요.</p>
        <div className={styles.visibilityOptions}>
          {(
            [
              ["private", "나만 보기"],
              ["friends", "친구만 보기"],
              ["public", "전체 공개"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className={styles.visibilityOption}>
              <input
                type="radio"
                name="collectionVisibility"
                value={value}
                checked={collectionVisibility === value}
                onChange={() => {
                  setCollectionVisibility(value);
                  setNotice("");
                }}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <p className={styles.visibilityDescription} aria-live="polite">
          {visibilityDescriptions[collectionVisibility]}
        </p>
      </fieldset>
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
      <button
        className={styles.save}
        type="submit"
        disabled={busy || !displayName.trim() || !changes}
      >
        {busy ? <LoadingIndicator size="small" label="저장 중…" /> : "저장"}
      </button>
    </form>
  );
}
