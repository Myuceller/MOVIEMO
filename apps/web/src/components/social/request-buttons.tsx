"use client";

import { useI18n } from "@moviemo/i18n/client";
import { ChevronDown, Inbox, Send } from "lucide-react";
import styles from "./friends-tab.module.css";

export type RequestTab = "incoming" | "outgoing";

type Props = {
  incomingCount?: number;
  outgoingCount?: string;
  expanded?: RequestTab | null;
  onToggle?: (tab: RequestTab) => void;
};

export function RequestButtons({ incomingCount, outgoingCount, expanded, onToggle }: Props) {
  const { t } = useI18n();
  const buttons = [
    { tab: "incoming", label: t("받은 요청"), icon: Inbox, count: incomingCount, pending: Boolean(incomingCount) },
    { tab: "outgoing", label: t("보낸 요청"), icon: Send, count: outgoingCount, pending: false },
  ] as const;

  return (
    <div className={styles.requestButtons}>
      {buttons.map(({ tab, label, icon: Icon, count, pending }) => (
        <button
          key={tab}
          type="button"
          aria-expanded={expanded === tab}
          onClick={() => onToggle?.(tab)}
        >
          <Icon size={17} aria-hidden="true" />
          {label}
          {count !== undefined && <span data-pending={pending}>{count}</span>}
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
