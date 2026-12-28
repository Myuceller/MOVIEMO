"use client";

import dynamic from "next/dynamic";
import { Flag } from "lucide-react";
import { useState } from "react";
import type { ReportTarget } from "@/lib/api/member-safety";
import styles from "./friends-tab.module.css";

const SafetyDialog = dynamic(() => import("./safety-dialog"));

interface SafetyActionsProps {
  viewerId?: string;
  target: ReportTarget;
  label: string;
  iconOnly?: boolean;
  onBlocked?: () => void;
}

export function SafetyActions({ viewerId, target, label, iconOnly = false, onBlocked }: SafetyActionsProps) {
  const [open, setOpen] = useState(false);
  if (!viewerId) {
    return <a className={styles.report} href="/support#reports" target="_blank" rel="noopener noreferrer"
      aria-label={`${label} 신고 방법 (새 창)`}>
      <Flag size={14} aria-hidden="true" /> 신고
    </a>;
  }
  if (viewerId === target.targetUserId) return null;
  return <>
    <button type="button" className={styles.report} aria-label={`${label} 신고 또는 차단`}
      aria-haspopup="dialog" title={iconOnly ? "신고 또는 차단" : undefined} onClick={() => setOpen(true)}>
      <Flag size={iconOnly ? 16 : 14} aria-hidden="true" />
      {!iconOnly && "신고·차단"}
    </button>
    {open && <SafetyDialog viewerId={viewerId} label={label} target={target}
      onClose={() => setOpen(false)} onBlocked={onBlocked} />}
  </>;
}
