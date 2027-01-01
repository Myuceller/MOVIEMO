"use client";

import { withExpectedSharing } from "@moviemo/domain";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Globe2, Info, LockKeyhole, UsersRound } from "lucide-react";
import { requestSocial } from "@/lib/api/social";
import { notifyProfileUpdated } from "@/lib/api/profile";
import { SharedRecordFields } from "@/components/social/shared-record-fields";
import { buildProfileChanges, type ProfileSettings } from "@/lib/profile-settings";
import { validateNickname } from "@/lib/profile-name";
import type { CollectionVisibility, OwnProfile } from "@moviemo/types";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import shimmer from "@/components/ui/content-skeleton.module.css";
import styles from "./social-settings.module.css";

const visibilityOptions = [
  { value: "private", label: defineMessage("나만 보기"), icon: LockKeyhole },
  { value: "friends", label: defineMessage("친구만 보기"), icon: UsersRound },
  { value: "public", label: defineMessage("전체 공개"), icon: Globe2 },
] as const;

const visibilityDescriptions: Record<CollectionVisibility, string> = {
  private: defineMessage("내 별점과 리뷰는 나만 볼 수 있어요."),
  friends: defineMessage("수락한 친구에게 영화 제목과 관람 사실이 공개돼요."),
  public: defineMessage("로그인하지 않은 사람도 영화 제목과 관람 사실을 볼 수 있어요."),
};
const listVisibilityNote = defineMessage("영화 리스트와 티어표는 각각 공개 범위를 설정해요.");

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
  const { t } = useI18n();
  if (!loading && !profile) {
    return <p className={styles.help}>{t("프로필을 다시 불러오면 설정을 변경할 수 있어요.")}</p>;
  }
  return <ProfileForm key={profile?.id} profile={profile} {...formProps} />;
}

type ProfileChanges = Partial<ProfileSettings>;

function ProfileForm({ profile, disabled, isSaving, onSavingChange }: SavingProps & { profile?: OwnProfile }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<ProfileChanges>({});
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const name = draft.displayName ?? profile?.displayName ?? "";
  const visibility = draft.collectionVisibility ?? profile?.collectionVisibility;
  const shareRatings = draft.shareRatings ?? profile?.shareRatings;
  const shareReviews = draft.shareReviews ?? profile?.shareReviews;
  const supportsSharing = profile?.shareRatings !== undefined && profile.shareReviews !== undefined;
  const nicknameError = !profile || name === profile.displayName ? undefined : validateNickname(name);
  const changes = profile && visibility
    ? buildProfileChanges(profile, { displayName: name, collectionVisibility: visibility, shareRatings, shareReviews })
    : null;

  useEffect(() => () => pending.current?.abort(), []);

  function editProfile(changes: ProfileChanges) {
    if (!profile) return;
    // 값을 원래대로 돌린 항목은 사진 변경 등으로 최신 프로필을 받으면 그 값을 따른다.
    setDraft({
      displayName: changes.displayName === profile.displayName ? undefined : changes.displayName,
      collectionVisibility: changes.collectionVisibility === profile.collectionVisibility
        ? undefined
        : changes.collectionVisibility,
      shareRatings: changes.shareRatings === profile.shareRatings ? undefined : changes.shareRatings,
      shareReviews: changes.shareReviews === profile.shareReviews ? undefined : changes.shareReviews,
    });
    setError("");
    setSaved(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || disabled || pending.current || !changes || nicknameError) return;
    const controller = new AbortController();
    pending.current = controller;
    onSavingChange(true);
    setError("");
    setSaved(false);
    try {
      const updated = await requestSocial<OwnProfile>(
        profile.id, "", { method: "PATCH", body: withExpectedSharing(profile, changes) }, controller.signal,
      );
      if (controller.signal.aborted) return;
      notifyProfileUpdated(updated);
      setDraft({});
      setSaved(true);
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : t("설정을 저장하지 못했어요. 다시 시도해 주세요."));
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) onSavingChange(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} aria-busy={!profile} inert={!profile}>
      <label className={styles.name}>
        {t("공개 닉네임")}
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
      {nicknameError && <p id="nickname-error" role="alert" className={styles.error}>{t(nicknameError)}</p>}
      <fieldset className={styles.sharing} disabled={disabled || !profile} aria-describedby="visibility-help">
        <legend>{t("내 기록 공개 범위")}</legend>
        <div className={styles.visibilityOptions}>
          {visibilityOptions.map(({ value, label, icon: Icon }) => (
            <label key={value} className={styles.visibilityOption}>
              <input
                type="radio"
                name="collectionVisibility"
                value={value}
                disabled={!supportsSharing && value !== "private"}
                checked={visibility === value}
                onChange={() => editProfile({ ...draft, collectionVisibility: value })}
              />
              <Icon size={19} aria-hidden="true" />
              {t(label)}
              <span className={styles.check} aria-hidden="true"><Check size={11} strokeWidth={3.5} /></span>
            </label>
          ))}
        </div>
        {profile && !supportsSharing && (
          <p className={styles.help}>{t("서버에서 별점과 리뷰를 따로 설정할 수 없어요. 지금은 나만 보기로만 변경할 수 있어요.")}</p>
        )}
        <SharedRecordFields
          enabled={supportsSharing && visibility !== "private"}
          shareRatings={shareRatings}
          shareReviews={shareReviews}
          onChange={changes => editProfile({ ...draft, ...changes })}
        />
        <div className={styles.explanation} id="visibility-help">
          <Info size={15} aria-hidden="true" />
          <div className={styles.visibilityDescription}>
            <div aria-hidden="true">
              <p>{t(visibilityDescriptions.public)}</p>
              <p>{t(listVisibilityNote)}</p>
            </div>
            <div>
              <p aria-live="polite">
                {visibility ? t(visibilityDescriptions[visibility]) : (
                  <span className={`${shimmer.block} ${styles.pendingDescription}`} />
                )}
              </p>
              <p>{t(listVisibilityNote)}</p>
            </div>
          </div>
        </div>
      </fieldset>
      <div className={styles.actions}>
        {saved && <span className={styles.success} role="status"><Check size={16} />{t("저장했어요.")}</span>}
        {error && <span className={styles.error} role="alert">{error}</span>}
        {profile && (changes || name !== profile.displayName) && (
          <button className={styles.cancel} type="button" disabled={disabled} onClick={() => editProfile({})}>{t("취소")}</button>
        )}
        <button className={styles.save} type="submit" disabled={disabled || !changes || !!nicknameError}>
          {isSaving ? <LoadingIndicator size="small" label={t("저장 중…")} /> : t("변경사항 저장")}
        </button>
      </div>
    </form>
  );
}
