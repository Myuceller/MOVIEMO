"use client";
import { useState, type CSSProperties } from "react";
import Image from "next/image";
import type { GroupMember } from "@/types/group";
import styles from "./group-detail.module.css";

/** A small round photo of a group member, without the profile ornaments. */
export function MemberFace({ member }: { member: GroupMember }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  let hash = 2166136261;
  for (const character of member.id) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  const hue = (hash >>> 0) % 360;

  return <i className={styles.face} style={{ "--face-hue": hue } as CSSProperties} title={member.name}>
    {member.avatarUrl && failedUrl !== member.avatarUrl
      ? <Image src={member.avatarUrl} alt="" width={28} height={28} unoptimized
        onError={() => setFailedUrl(member.avatarUrl)} />
      : member.name.slice(0, 1)}
  </i>;
}
