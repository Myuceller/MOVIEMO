"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useState } from "react";
import { Check } from "lucide-react";
import { Modal } from "@/components/moviemo/ui";
import { useOwnProfile } from "@/hooks/use-own-profile";
import { notifyProfileUpdated } from "@/lib/api/profile";
import { requestSocial } from "@/lib/api/social";
import type { CollectionVisibility, OwnProfile } from "@moviemo/types";
import { VisibilityLineSkeleton } from "./friends-tab-skeleton";
import styles from "./visibility-line.module.css";

const visibilityChoices: { value: CollectionVisibility; label: string; description: string }[] = [
  { value: "private", label: defineMessage("나만 보기"), description: defineMessage("내 별점과 리뷰를 나만 볼 수 있어요.") },
  { value: "friends", label: defineMessage("친구에게만"), description: defineMessage("수락한 친구가 내 별점과 리뷰를 볼 수 있어요.") },
  { value: "public", label: defineMessage("전체 공개"), description: defineMessage("다른 회원도 내 별점과 리뷰를 볼 수 있고, 로그인하지 않은 방문자에게도 공개 기록으로 보여요.") },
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

  return <>
    <button type="button" className={styles.line} onClick={() => setIsOpen(true)}>
      <span>{t("내 기록 공개")}{" "}<b>{t(findChoice(profile.collectionVisibility).label)}</b></span>
      <i aria-hidden="true">›</i>
    </button>
    {isOpen && <VisibilitySheet userId={userId} profile={profile} onClose={() => setIsOpen(false)} />}
  </>;
}

function VisibilitySheet({ userId, profile, onClose }: { userId: string; profile: OwnProfile; onClose: () => void }) {
  const { t } = useI18n();
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function choose(visibility: CollectionVisibility) {
    if (isSaving || visibility === profile.collectionVisibility) return;
    setIsSaving(true);
    setErrorMessage("");
    try {
      const saved = await requestSocial<OwnProfile>(userId, "", {
        method: "PATCH",
        body: { collectionVisibility: visibility },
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
        aria-pressed={choice.value === profile.collectionVisibility}
        disabled={isSaving}
        onClick={() => void choose(choice.value)}
      >
        <span>
          <strong>{t(choice.label)}</strong>
          <small>{t(choice.description)}</small>
        </span>
        <Check size={22} aria-hidden="true" />
      </button>)}
    </div>
  </Modal>;
}
