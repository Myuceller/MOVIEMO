"use client";

import { withExpectedSharing } from "@moviemo/domain";
import { buildProfileChanges } from "@/lib/profile-settings";
import { SharedRecordFields } from "./shared-record-fields";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { Check, Globe, LockKeyhole, Users } from "lucide-react";
import { Modal } from "@/components/moviemo/ui";
import { useOwnProfile } from "@/hooks/use-own-profile";
import { notifyProfileUpdated } from "@/lib/api/profile";
import { requestSocial } from "@/lib/api/social";
import type { CollectionVisibility, OwnProfile } from "@moviemo/types";
import { VisibilityLineSkeleton } from "./friends-tab-skeleton";
import styles from "./visibility-line.module.css";

const visibilityChoices: { value: CollectionVisibility; label: string; description: string }[] = [
  { value: "private", label: defineMessage("나만 보기"), description: defineMessage("내 별점과 리뷰를 나만 볼 수 있어요.") },
  { value: "friends", label: defineMessage("친구에게만"), description: defineMessage("수락한 친구에게 영화 제목과 관람 사실이 공개돼요.") },
  { value: "public", label: defineMessage("전체 공개"), description: defineMessage("로그인하지 않은 사람도 영화 제목과 관람 사실을 볼 수 있어요.") },
];

function findChoice(visibility: CollectionVisibility) {
  return visibilityChoices.find(choice => choice.value === visibility) ?? visibilityChoices[0];
}

/** One line at the top of the friends screen: who can see my records, with a sheet to change it. */
export function VisibilityLine({ userId }: { userId: string }) {
  const { t } = useI18n();
  const { profile, loading } = useOwnProfile(userId);
  const [isOpen, setIsOpen] = useState(false);
  if (loading) return <VisibilityLineSkeleton />;
  if (!profile) return null;

  const visibility = findChoice(profile.collectionVisibility);
  const Icon = { private: LockKeyhole, public: Globe, friends: Users }[visibility.value];
  return <>
    <button
      type="button"
      className={styles.line}
      aria-label={t("내 기록 공개") + " " + t(visibility.label)}
      onClick={() => setIsOpen(true)}
    >
      <Icon size={16} aria-hidden="true" />
      <span>{t("내 기록 공개")} <b>{t(visibility.label)}</b></span>
      <small>{t("공개 범위")}</small>
    </button>
    {isOpen && <VisibilitySheet
      key={[profile.id, profile.collectionVisibility, profile.shareRatings, profile.shareReviews].join("/")}
      userId={userId} profile={profile} onClose={() => setIsOpen(false)} />}
  </>;
}

function VisibilitySheet({ userId, profile, onClose }: { userId: string; profile: OwnProfile; onClose: () => void }) {
  const { t } = useI18n();
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [draft, setDraft] = useState(profile);
  const changes = buildProfileChanges(profile, { ...draft, displayName: profile.displayName });
  const supportsSharing = profile.shareRatings !== undefined && profile.shareReviews !== undefined;

  async function saveSharing() {
    if (isSaving || !changes) return;
    setIsSaving(true);
    setErrorMessage("");
    try {
      const saved = await requestSocial<OwnProfile>(userId, "", {
        method: "PATCH",
        body: withExpectedSharing(profile, changes),
      });
      notifyProfileUpdated(saved);
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : t("공개 범위를 저장하지 못했어요."));
      setIsSaving(false);
    }
  }

  return <Modal title={t("내 기록 공개 범위")} onClose={onClose}>
    <div className={styles.sheet}>
      <p className={styles.intro}>{t("별점과 리뷰를 누가 볼 수 있는지 정해요. 영화 리스트와 티어는 각각 따로 정해요.")}</p>
      {errorMessage && <p role="alert" className={styles.error}>{errorMessage}</p>}
      {visibilityChoices.map(choice => <button
        type="button"
        key={choice.value}
        className={styles.choice}
        aria-pressed={choice.value === draft.collectionVisibility}
        disabled={isSaving || (!supportsSharing && choice.value !== "private")}
        onClick={() => setDraft({ ...draft, collectionVisibility: choice.value })}
      >
        <span>
          <strong>{t(choice.label)}</strong>
          <small>{t(choice.description)}</small>
        </span>
        <Check size={22} aria-hidden="true" />
      </button>)}
      {supportsSharing ? (
        <SharedRecordFields
          enabled={draft.collectionVisibility !== "private"}
          disabled={isSaving}
          shareRatings={draft.shareRatings}
          shareReviews={draft.shareReviews}
          onChange={fields => setDraft({ ...draft, ...fields })}
        />
      ) : (
        <p className={styles.intro}>{t("서버에서 별점과 리뷰를 따로 설정할 수 없어요. 지금은 나만 보기로만 변경할 수 있어요.")}</p>
      )}
      <button type="button" className={styles.save} disabled={isSaving || !changes} onClick={saveSharing}>
        {t("변경사항 저장")}
      </button>
    </div>
  </Modal>;
}
