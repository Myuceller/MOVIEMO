"use client";

import { useI18n } from "@moviemo/i18n/client";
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
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!viewerId) {
    return <a className={styles.report} href="/support#reports" target="_blank" rel="noopener noreferrer"
      aria-label={t("{label} 신고 방법 (새 창)", { label })}>
      <Flag size={14} aria-hidden="true" /> {" "}{t("신고")}
    </a>;
  }
  if (viewerId === target.targetUserId) return null;
  return <>
    <button type="button" className={styles.report} aria-label={t("{label} 신고 또는 차단", { label })}
      aria-haspopup="dialog" title={iconOnly ? t("신고 또는 차단") : undefined} onClick={() => setOpen(true)}>
      <Flag size={iconOnly ? 16 : 14} aria-hidden="true" />
      {!iconOnly && t("신고·차단")}
    </button>
    {open && <SafetyDialog viewerId={viewerId} label={label} target={target}
      onClose={() => setOpen(false)} onBlocked={onBlocked} />}
  </>;
}
