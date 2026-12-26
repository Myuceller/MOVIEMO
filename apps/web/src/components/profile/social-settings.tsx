"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Globe2, Info, LockKeyhole, UsersRound } from "lucide-react";
import { requestSocial } from "@/lib/api/social";
import { notifyProfileUpdated } from "@/lib/api/profile";
import { validateNickname } from "@/lib/profile-name";
import type { CollectionVisibility, OwnProfile } from "@/types/social";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import shimmer from "@/components/ui/content-skeleton.module.css";
import styles from "./social-settings.module.css";

const visibilityOptions = [
  { value: "private", label: "나만 보기", icon: LockKeyhole },
  { value: "friends", label: "친구만 보기", icon: UsersRound },
  { value: "public", label: "전체 공개", icon: Globe2 },
] as const;

const visibilityDescriptions: Record<CollectionVisibility, string> = {
  private: "내 별점과 리뷰는 나만 볼 수 있어요.",
  friends: "친구만 내 별점과 리뷰를 볼 수 있어요.",
  public: "비회원도 지금까지 남긴 별점과 리뷰, 앞으로 남길 기록을 볼 수 있어요.",
};
const listVisibilityNote = "영화 리스트와 티어표는 각각 공개 범위를 설정해요.";

interface SavingProps {
  disabled: boolean;
  isSaving: boolean;
  onSavingChange: (saving: boolean) => void;
}

interface SocialSettingsProps extends SavingProps {
  profile?: OwnProfile;
  loading: boolean;
}

export function SocialSettings({ profile, loading, ...formProps }: SocialSettingsProps) {
  if (!loading && !profile) {
    return <p className={styles.help}>프로필을 다시 불러오면 설정을 변경할 수 있어요.</p>;
  }
  return <ProfileForm key={profile?.id} profile={profile} {...formProps} />;
}

type ProfileChanges = Partial<Pick<OwnProfile, "displayName" | "collectionVisibility">>;

function ProfileForm({ profile, disabled, isSaving, onSavingChange }: SavingProps & { profile?: OwnProfile }) {
  const [draft, setDraft] = useState<ProfileChanges>({});
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const name = draft.displayName ?? profile?.displayName ?? "";
  const visibility = draft.collectionVisibility ?? profile?.collectionVisibility;
  const nicknameError = !profile || name === profile.displayName ? undefined : validateNickname(name);
  const changed = !!profile && (name.trim() !== profile.displayName || visibility !== profile.collectionVisibility);

  useEffect(() => () => pending.current?.abort(), []);

  function editProfile(changes: ProfileChanges) {
    if (!profile) return;
    // 값을 원래대로 돌린 항목은 사진 변경 등으로 최신 프로필을 받으면 그 값을 따른다.
    setDraft({
      displayName: changes.displayName === profile.displayName ? undefined : changes.displayName,
      collectionVisibility: changes.collectionVisibility === profile.collectionVisibility
        ? undefined
        : changes.collectionVisibility,
    });
    setError("");
    setSaved(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || disabled || pending.current || !changed || nicknameError) return;
    // 다른 기기에서 바꾼 공개 범위를 이전 값으로 덮지 않도록 수정한 항목만 보낸다.
    const changes: ProfileChanges = {};
    if (name.trim() !== profile.displayName) changes.displayName = name.trim();
    if (visibility !== profile.collectionVisibility) changes.collectionVisibility = visibility;
    const controller = new AbortController();
    pending.current = controller;
    onSavingChange(true);
    setError("");
    setSaved(false);
    try {
      const updated = await requestSocial<OwnProfile>(
        profile.id, "", { method: "PATCH", body: changes }, controller.signal,
      );
      if (controller.signal.aborted) return;
      notifyProfileUpdated(updated);
      setDraft({});
      setSaved(true);
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : "설정을 저장하지 못했어요. 다시 시도해 주세요.");
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) onSavingChange(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} aria-busy={!profile} inert={!profile}>
      <label className={styles.name}>
        공개 닉네임
        <span className={styles.inputBox}>
          <input
            name={profile ? "displayName" : undefined}
            autoComplete="nickname"
            value={name}
            required
            maxLength={30}
            disabled={disabled || !profile}
            aria-invalid={!!nicknameError}
            aria-describedby={nicknameError ? "nickname-error" : undefined}
            onChange={event => editProfile({ ...draft, displayName: event.target.value })}
          />
          <span className={styles.counter} aria-hidden="true">
            {profile && `${name.length} / 30`}
          </span>
          {!profile && <span className={`${shimmer.block} ${styles.pendingNickname}`} />}
        </span>
      </label>
      {nicknameError && <p id="nickname-error" role="alert" className={styles.error}>{nicknameError}</p>}
      <fieldset className={styles.sharing} disabled={disabled || !profile} aria-describedby="visibility-help">
        <legend>컬렉션 공개 범위</legend>
        <div className={styles.visibilityOptions}>
          {visibilityOptions.map(({ value, label, icon: Icon }) => (
            <label key={value} className={styles.visibilityOption}>
              <input
                type="radio"
                name="collectionVisibility"
                value={value}
                checked={visibility === value}
                onChange={() => editProfile({ ...draft, collectionVisibility: value })}
              />
              <Icon size={19} aria-hidden="true" />
              {label}
              <span className={styles.check} aria-hidden="true"><Check size={11} strokeWidth={3.5} /></span>
            </label>
          ))}
        </div>
        <div className={styles.explanation} id="visibility-help">
          <Info size={15} aria-hidden="true" />
          <div className={styles.visibilityDescription}>
            <div aria-hidden="true">
              <p>{visibilityDescriptions.public}</p>
              <p>{listVisibilityNote}</p>
            </div>
            <div>
              <p aria-live="polite">
                {visibility ? visibilityDescriptions[visibility] : (
                  <span className={`${shimmer.block} ${styles.pendingDescription}`} />
                )}
              </p>
              <p>{listVisibilityNote}</p>
            </div>
          </div>
        </div>
      </fieldset>
      <div className={styles.actions}>
        {saved && <span className={styles.success} role="status"><Check size={16} />저장했어요.</span>}
        {error && <span className={styles.error} role="alert">{error}</span>}
        {profile && (changed || name !== profile.displayName) && (
          <button className={styles.cancel} type="button" disabled={disabled} onClick={() => editProfile({})}>취소</button>
        )}
        <button className={styles.save} type="submit" disabled={disabled || !changed || !!nicknameError}>
          {isSaving ? <LoadingIndicator size="small" label="저장 중…" /> : "변경사항 저장"}
        </button>
      </div>
    </form>
  );
}
