"use client";

import { useI18n } from "@moviemo/i18n/client";
import styles from "./friends-tab.module.css";

export type DirectoryTab = "friends" | "incoming" | "outgoing";

type Props = {
  selected?: DirectoryTab;
  friendCount?: number;
  incomingCount?: number;
  outgoingCount?: string;
  onSelect?: (tab: DirectoryTab) => void;
};

export function DirectoryTabs({ selected = "friends", friendCount, incomingCount, outgoingCount, onSelect }: Props) {
  const { t } = useI18n();
  const tabs = [
    { id: "friends", label: t("내 친구"), count: friendCount },
    { id: "incoming", label: t("받은 요청"), count: incomingCount },
    { id: "outgoing", label: t("보낸 요청"), count: outgoingCount },
  ] as const;

  return (
    <div className={styles.directoryTabs} role="group" aria-label={t("친구 목록과 요청")}>
      {tabs.map(({ id, label, count }) => (
        <button
          key={id}
          type="button"
          aria-pressed={selected === id}
          onClick={() => onSelect?.(id)}
        >
          {label}
          {!!count && <span data-incoming={id === "incoming"}>{count}</span>}
        </button>
      ))}
    </div>
  );
}
