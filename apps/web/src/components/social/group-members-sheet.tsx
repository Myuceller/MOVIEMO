"use client";
import { SafetyActions } from "./safety-actions";
import { useState } from "react";
import { Modal } from "@/components/moviemo/ui";
import type { GroupAction, GroupDetail, GroupMember } from "@/types/group";
import { MemberFace } from "./member-face";
import styles from "./group-detail.module.css";

/** What the viewer is about to do and still has to confirm. */
type Departure = { type: "remove"; member: GroupMember } | { type: "leave" };

export function GroupMembersSheet({ userId, detail, isSaving, errorMessage, onAction, onInvite, onLeave, onClose }: {
  userId: string;
  detail: GroupDetail;
  isSaving: boolean;
  errorMessage: string;
  onAction: (action: GroupAction) => Promise<boolean>;
  onInvite: () => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const [departure, setDeparture] = useState<Departure | null>(null);
  const groupId = detail.group.id;
  const isOwner = detail.group.ownerId === userId;

  async function removeMember(memberId: string) {
    if (await onAction({ action: "removeMember", groupId, memberId })) setDeparture(null);
  }

  function confirmDeparture() {
    if (departure?.type === "remove") void removeMember(departure.member.id);
    if (departure?.type === "leave") onLeave();
  }

  if (departure) {
    const isLeaving = departure.type === "leave";
    return <Modal title={isLeaving ? "그룹 나가기" : "내보내기"} onClose={onClose}>
      <div className={styles.sheet}>
        {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
        <p className={styles.confirmText}>
          {isLeaving ? "이 그룹에서 나갈까요?" : `${departure.member.name}님을 내보낼까요?`}
        </p>
        <p className={styles.note}>
          투표한 표와 올린 리스트는 그룹에서 빠지고,<br />추천한 영화와 함께 본 기록은 남아요.
        </p>
        <button type="button" className={styles.main} disabled={isSaving} onClick={confirmDeparture}>
          {isLeaving ? "나가기" : "내보내기"}
        </button>
        <div className={styles.links}>
          <button type="button" className={styles.link} onClick={() => setDeparture(null)}>취소</button>
        </div>
      </div>
    </Modal>;
  }

  return <Modal title={`멤버 ${detail.members.length}명`} onClose={onClose}>
    <div className={styles.sheet}>
      {errorMessage && <p role="alert" className={styles.alert}>{errorMessage}</p>}
      {detail.members.map((member) => <div key={member.id} className={styles.person}>
        <MemberFace member={member} />
        <span className={styles.personName}>
          {member.name}
          {member.id === detail.group.ownerId && <small>방장</small>}
          {member.id === userId && <small>나</small>}
        </span>
        {member.id !== userId && (
          <div className={styles.memberActions}>
            <SafetyActions viewerId={userId} target={{ targetType: "profile", targetUserId: member.id }}
              label={`${member.name} 회원`} onBlocked={onClose} />
            {isOwner && <button type="button" className={styles.small}
              aria-label={`${member.name} 내보내기`} onClick={() => setDeparture({ type: "remove", member })}>
              내보내기
            </button>}
          </div>
        )}
      </div>)}
      {detail.pendingInvites.map((invitee) => <div key={invitee.id} className={styles.person}>
        <MemberFace member={invitee} />
        <span className={styles.personName}>{invitee.name}<small>초대함 · 수락 전</small></span>
        <button type="button" className={styles.small} disabled={isSaving}
          aria-label={`${invitee.name} 초대 취소`} onClick={() => void removeMember(invitee.id)}>
          취소
        </button>
      </div>)}
      {isOwner
        ? <button type="button" className={styles.add} onClick={onInvite}>＋ 친구 초대</button>
        : <div className={styles.links}>
          <button type="button" className={styles.link} onClick={() => setDeparture({ type: "leave" })}>
            그룹 나가기
          </button>
        </div>}
    </div>
  </Modal>;
}
