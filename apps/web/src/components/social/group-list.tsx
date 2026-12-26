"use client";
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
  return <section className={styles.screen} aria-label="내 그룹">
    <div className={styles.bar}>
      <span>
        {overview && `그룹 ${overview.groups.length}개`}
        {!overview && !errorMessage && <TextPlaceholder width="4em" />}
      </span>
      <button type="button" onClick={onCreate}>＋ 새 그룹</button>
    </div>
    {errorMessage && <p role="alert" className={styles.alert}>
      {errorMessage} <button type="button" className={styles.link} onClick={onRetry}>다시 시도</button>
    </p>}
    {overview && overview.invitations.length > 0 && <div className={styles.invitations}>
      <h2>받은 초대 <em>{overview.invitations.length}</em></h2>
      {overview.invitations.map((invitation) => <article key={invitation.id} className={styles.invitation}>
        <div className={styles.listText}>
          <strong>{invitation.name}</strong>
          <small>{invitation.inviterName}님이 초대했어요</small>
        </div>
        <button type="button" className={styles.action} data-quiet disabled={isSaving}
          onClick={() => onRespond(invitation.id, "decline")}>거절</button>
        <button type="button" className={styles.action} disabled={isSaving}
          onClick={() => onRespond(invitation.id, "accept")}>수락</button>
      </article>)}
    </div>}
    {!overview && !errorMessage && <GroupListSkeleton invitationCount={incomingInvitations} />}
    {overview?.groups.map((group) => <button type="button" key={group.id} className={styles.groupRow}
      onClick={() => onSelect(group.id)}>
      <GroupPhoto userId={userId} groupId={group.id} hasPhoto={group.hasPhoto} />
      <span className={styles.listText}>
        <strong>{group.name}</strong>
        <small>멤버 {group.memberCount}명</small>
      </span>
      <span className={styles.arrow} aria-hidden="true">›</span>
    </button>)}
    {overview && !overview.groups.length && <p className={styles.empty}>
      친구들과 볼 영화를 함께 정하는 그룹을 만들어 보세요.
    </p>}
  </section>;
}
