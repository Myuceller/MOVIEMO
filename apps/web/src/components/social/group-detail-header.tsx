"use client";
import { ArrowLeft } from "lucide-react";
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
  return <header>
    <div className={styles.top}>
      <button type="button" className={styles.back} onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> 그룹
      </button>
    </div>
    <div className={styles.identity}>
      {photo}
      <div className={styles.identityText}>
        <h1>{groupName}</h1>
        <button type="button" className={styles.members} onClick={onOpenMembers}>
          <span className={styles.faces} aria-hidden="true">
            {members.slice(0, SHOWN_FACE_COUNT).map((member) =>
              <MemberFace key={member.id} member={member} />)}
          </span>
          <span>{members.length}명</span>
          <b>멤버 ›</b>
        </button>
      </div>
    </div>
  </header>;
}
