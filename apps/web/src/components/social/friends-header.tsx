"use client";

import type { ReactNode } from "react";
import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { SlidingGroup } from "@/components/ui/sliding-group";
import Link from "next/link";
import { Settings } from "lucide-react";
import { RequestBadge } from "./request-badge";
import styles from "./friends-tab.module.css";

export type FriendsMenu = "groups" | "friends";

const menuItems: { id: FriendsMenu; label: string }[] = [
  { id: "groups", label: defineMessage("그룹") },
  { id: "friends", label: defineMessage("친구") },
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
    <>
      <div className={styles.titleRow}>
        <h1>{t("친구")}</h1>
        {invitationNotice}
        {onSelect ? (
          <Link href="/settings" className={styles.gear} aria-label={t("프로필 설정")}>{gear}</Link>
        ) : (
          <span className={styles.gear}>{gear}</span>
        )}
      </div>
      <SlidingGroup className={styles.menu} label={t("친구와 그룹 메뉴")} value={selectedMenu}>
        {menuItems.map(item => {
          const showsRequestCount = item.id === "friends" && incomingRequests > 0;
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
      </SlidingGroup>
    </>
  );
}
