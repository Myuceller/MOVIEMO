import type { CSSProperties } from "react";
import Link from "next/link";
import { Settings } from "lucide-react";
import { RequestBadge } from "./request-badge";
import styles from "./friends-tab.module.css";

export type FriendsMenu = "groups" | "friends";

const menuItems: { id: FriendsMenu; label: string }[] = [
  { id: "groups", label: "그룹" },
  { id: "friends", label: "친구" },
];

interface FriendsHeaderProps {
  selectedMenu: FriendsMenu;
  incomingRequests?: number;
  onSelect?: (menu: FriendsMenu) => void;
}

export function FriendsHeader({ selectedMenu, incomingRequests = 0, onSelect }: FriendsHeaderProps) {
  const selectedIndex = menuItems.findIndex(item => item.id === selectedMenu);
  const gear = <Settings size={20} aria-hidden="true" />;

  return (
    <>
      <div className={styles.titleRow}>
        <h1>친구들의 장면</h1>
        {onSelect ? (
          <Link href="/settings" className={styles.gear} aria-label="프로필 설정">{gear}</Link>
        ) : (
          <span className={styles.gear}>{gear}</span>
        )}
      </div>
      <div className={styles.menu} role="group" aria-label="친구와 그룹 메뉴">
        {menuItems.map(item => {
          const showsRequestCount = item.id === "friends" && incomingRequests > 0;
          return <button
            type="button"
            key={item.id}
            aria-label={showsRequestCount ? `친구, 받은 요청 ${incomingRequests}개` : undefined}
            aria-pressed={selectedMenu === item.id}
            onClick={onSelect && (() => onSelect(item.id))}
          >
            <span className={styles.menuLabel}>
              {item.label}
              {showsRequestCount && <RequestBadge count={incomingRequests} />}
            </span>
          </button>;
        })}
        <i className={styles.menuLine} style={{ "--menu-index": selectedIndex } as CSSProperties} aria-hidden="true" />
      </div>
    </>
  );
}
