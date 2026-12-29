"use client";

import { useI18n } from "@moviemo/i18n/client";
import { GroupBackButton } from "./group-navigation";
import type { ReactNode } from "react";
import type { GroupMember } from "@/types/group";
import { MemberFace } from "./member-face";
import styles from "./group-detail.module.css";

const SHOWN_FACE_COUNT = 5;

export function GroupDetailHeader({ groupName, photo, members, onBack, onOpenMembers }: {
  groupName: string;
  photo: ReactNode;
  members: GroupMember[];
  onBack: () => void;
  onOpenMembers: () => void;
}) {
  const { t } = useI18n();
  return <header>
    <GroupBackButton onBack={onBack} />
    <div className={styles.identity}>
      {photo}
      <div className={styles.identityText}>
        <h1>{groupName}</h1>
        <button type="button" className={styles.members} onClick={onOpenMembers}>
          <span className={styles.faces} aria-hidden="true">
            {members.slice(0, SHOWN_FACE_COUNT).map((member) =>
              <MemberFace key={member.id} member={member} />)}
          </span>
          <span>{t("멤버 {count}명", { count: members.length })}</span>
          <b>{t("멤버 ›")}</b>
        </button>
      </div>
    </div>
  </header>;
}
