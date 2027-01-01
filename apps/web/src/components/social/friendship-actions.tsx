"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef, useState } from "react";
import { UserCheck, UserPlus } from "lucide-react";
import { trackFeature } from "@/lib/analytics/events";
import type { FriendshipAction, SocialProfile } from "@moviemo/types";
import { publishSocialUpdate, requestSocial } from "@/lib/api/social";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import styles from "./friends-tab.module.css";

/** Sends one friendship action (request, accept, remove...) for `personId` and tells the screens to refresh. */
export function useFriendshipAction(userId: string, personId: string) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function act(action: FriendshipAction) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true); setError("");
    try {
      await requestSocial(userId, "", { method: "PUT", body: { userId: personId, action } }, controller.signal);
      if (!controller.signal.aborted) {
        trackFeature("friendship_action_taken");
        publishSocialUpdate(userId);
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : t("친구 요청을 처리하지 못했어요."));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return { busy, error, act };
}

/** Buttons for a person who is not a friend yet; removing a friend lives in the profile screen's menu. */
export function FriendshipActions({ userId, person, showSentStatus = true }: {
  userId: string;
  person: SocialProfile;
  showSentStatus?: boolean;
}) {
  const { t } = useI18n();
  const { busy, error, act } = useFriendshipAction(userId, person.id);
  if (person.id === userId) return null;
  return <div className={styles.friendship}>
    <div className={styles.actions} aria-busy={busy}>
      {person.friendship === "none" && <button type="button" className={styles.action} disabled={busy} onClick={() => void act("request")}><UserPlus size={16} aria-hidden="true" />{t("친구 요청")}</button>}
      {person.friendship === "outgoing" && <>
        {showSentStatus && <span className={styles.state}>{t("요청 보냄")}</span>}
        <button type="button" className={`${styles.action} ${styles.secondary}`} disabled={busy} onClick={() => void act("cancel")}>
          {t("요청 취소")}
        </button>
      </>}
      {person.friendship === "incoming" && <><button type="button" className={styles.action} disabled={busy} onClick={() => void act("accept")}>{t("수락")}</button><button type="button" className={`${styles.action} ${styles.secondary}`} disabled={busy} onClick={() => void act("decline")}>{t("거절")}</button></>}
      {person.friendship === "friends" && <span className={styles.state}><UserCheck size={16} aria-hidden="true" />{t("친구")}</span>}
    </div>
    {busy && <span className={styles.state}><LoadingIndicator size="small" label={t("처리 중…")} /></span>}
    {error && <p className={styles.error} role="alert">{error}<button type="button" onClick={() => publishSocialUpdate(userId)}>{t("새로고침")}</button></p>}
  </div>;
}
