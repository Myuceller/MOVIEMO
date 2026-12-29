"use client";

import { useI18n } from "@moviemo/i18n/client";
import { GroupListSkeleton } from "./group-skeletons";
import { TextPlaceholder } from "./social-placeholder";
import type { GroupOverview } from "@/types/group";
import { GroupPhoto } from "./group-photo";
import styles from "./group-detail.module.css";

/** The signed-in member's groups and the invitations waiting for an answer. */
export function GroupList({ userId, overview, incomingInvitations, isSaving, errorMessage, onCreate, onSelect, onRespond, onRetry }: {
  userId: string;
  overview: GroupOverview | null;
  incomingInvitations: number;
  isSaving: boolean;
  errorMessage: string;
  onCreate: () => void;
  onSelect: (groupId: string) => void;
  onRespond: (groupId: string, action: "accept" | "decline") => void;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  return <section className={styles.screen} aria-label={t("내 그룹")}>
    <div className={styles.bar}>
      <span>
        {overview && t("그룹 {count}개", { count: overview.groups.length })}
        {!overview && !errorMessage && <TextPlaceholder width="4em" />}
      </span>
      <button type="button" onClick={onCreate}>{t("＋ 새 그룹")}</button>
    </div>
    {errorMessage && <p role="alert" className={styles.alert}>
      {errorMessage} <button type="button" className={styles.link} onClick={onRetry}>{t("다시 시도")}</button>
    </p>}
    {overview && overview.invitations.length > 0 && <div className={styles.invitations}>
      <h2>{t("받은 초대")}{" "}<em>{overview.invitations.length}</em></h2>
      {overview.invitations.map((invitation) => <article key={invitation.id} className={styles.invitation}>
        <div className={styles.listText}>
          <strong>{invitation.name}</strong>
          <small>{t("{name}님이 초대했어요", { name: invitation.inviterName })}</small>
        </div>
        <button type="button" className={styles.action} data-quiet disabled={isSaving}
          onClick={() => onRespond(invitation.id, "decline")}>{t("거절")}</button>
        <button type="button" className={styles.action} disabled={isSaving}
          onClick={() => onRespond(invitation.id, "accept")}>{t("수락")}</button>
      </article>)}
    </div>}
    {!overview && !errorMessage && <GroupListSkeleton invitationCount={incomingInvitations} />}
    {overview?.groups.map((group) => <button type="button" key={group.id} className={styles.groupRow}
      onClick={() => onSelect(group.id)}>
      <GroupPhoto userId={userId} groupId={group.id} hasPhoto={group.hasPhoto} />
      <span className={styles.listText}>
        <strong>{group.name}</strong>
        <small>{t("멤버 {count}명", { count: group.memberCount })}</small>
      </span>
      <span className={styles.arrow} aria-hidden="true">›</span>
    </button>)}
    {overview && !overview.groups.length && <p className={styles.empty}>
      {t("친구들과 볼 영화를 함께 정하는 그룹을 만들어 보세요.")}
    </p>}
  </section>;
}
