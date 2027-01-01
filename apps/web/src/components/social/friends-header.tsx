"use client";

import type { ReactNode } from "react";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import Link from "next/link";
import { Settings } from "lucide-react";
import { RequestBadge } from "./request-badge";
import styles from "./friends-tab.module.css";

export type FriendsMenu = "groups" | "friends";

const menuItems: { id: FriendsMenu; label: string }[] = [
  { id: "friends", label: defineMessage("친구") },
  { id: "groups", label: defineMessage("그룹") },
];

interface FriendsHeaderProps {
  selectedMenu: FriendsMenu;
  incomingRequests?: number;
  invitationNotice?: ReactNode;
  onSelect?: (menu: FriendsMenu) => void;
}

export function FriendsHeader({ selectedMenu, incomingRequests = 0, invitationNotice, onSelect }: FriendsHeaderProps) {
  const { t } = useI18n();
  const gear = <Settings size={20} aria-hidden="true" />;

  return (
    <div className={styles.titleRow}>
      <h1 className="sr-only">{selectedMenu === "friends" ? t("친구") : t("그룹")}</h1>
      <div className={styles.menu} role="group" aria-label={t("친구와 그룹 메뉴")}>
        {menuItems.map(item => {
          const showsRequestCount = item.id === "friends" && selectedMenu === "groups" && incomingRequests > 0;
          return <button
            type="button"
            key={item.id}
            aria-label={showsRequestCount ? t("친구, 받은 요청 {incomingRequests}개", { incomingRequests }) : undefined}
            aria-pressed={selectedMenu === item.id}
            onClick={onSelect && (() => onSelect(item.id))}
          >
            <span className={styles.menuLabel}>
              {t(item.label)}
              {showsRequestCount && <RequestBadge count={incomingRequests} />}
            </span>
          </button>;
        })}
      </div>
      {invitationNotice}
      {onSelect ? (
        <Link href="/settings" className={styles.gear} aria-label={t("프로필 설정")}>{gear}</Link>
      ) : (
        <span className={styles.gear}>{gear}</span>
      )}
    </div>
  );
}
