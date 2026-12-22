import Link from "next/link";
import { useSyncExternalStore, type CSSProperties } from "react";
import { Settings } from "lucide-react";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { parseGroupLocation, readLocationHash, subscribeToLocation } from "@/lib/group-navigation";
import { RequestBadge } from "./request-badge";
import styles from "./friends-tab.module.css";

export type FriendsMenu = "groups" | "friends";

const menuItems: { id: FriendsMenu; label: string }[] = [
  { id: "groups", label: "그룹" },
  { id: "friends", label: "친구" },
];

export function FriendsHeader({ selectedMenu, incomingRequests = 0, onSelect }: {
  selectedMenu: FriendsMenu;
  incomingRequests?: number;
  onSelect?: (menu: FriendsMenu) => void;
}) {
  const selectedIndex = menuItems.findIndex(item => item.id === selectedMenu);
  return <>
    <div className={styles.titleRow}>
      <h1>친구들의 장면</h1>
      <Link href="/settings" className={styles.gear} aria-label="프로필 설정"><Settings size={20} aria-hidden="true" /></Link>
    </div>
    <div className={styles.menu} role="group" aria-label="친구와 그룹 메뉴">
      {menuItems.map(item => {
        const showsRequestCount = item.id === "friends" && incomingRequests > 0;
        return <button
          type="button"
          key={item.id}
          aria-label={showsRequestCount ? `친구, 받은 요청 ${incomingRequests}개` : undefined}
          aria-pressed={selectedMenu === item.id}
          disabled={!onSelect}
          onClick={() => onSelect?.(item.id)}
        >
          <span className={styles.menuLabel}>
            {item.label}
            {showsRequestCount && <RequestBadge count={incomingRequests} />}
          </span>
        </button>;
      })}
      <i className={styles.menuLine} style={{ "--menu-index": selectedIndex } as CSSProperties} aria-hidden="true" />
    </div>
  </>;
}

// Before sign-in is known the destination may be the public feed.
export function FriendsSessionSkeleton() {
  return <section className={styles.page} aria-hidden="true">
    <div className={styles.titleRow}><h1><span className={styles.pendingTitle} /></h1></div>
    <div className={styles.pendingMenu} />
    <div className={styles.toolbar}>
      <div className={styles.search}><span className={styles.pendingSearch} /></div>
    </div>
    <ContentSkeleton variant="people" count={2} label="친구 화면을 불러오는 중" />
  </section>;
}

export function FriendsSkeleton() {
  const hash = useSyncExternalStore(subscribeToLocation, readLocationHash, () => "");
  const group = parseGroupLocation(hash);
  return <section className={styles.page}>
    {!group?.groupId && <FriendsHeader selectedMenu={group ? "groups" : "friends"} />}
    {!group && <div className={styles.toolbar} aria-hidden="true">
      <div className={styles.search}><span className={styles.pendingSearch} /></div>
    </div>}
    {group
      ? <ContentSkeleton variant={group.groupId ? "group-detail" : "groups"} label="그룹을 불러오는 중" />
      : <ContentSkeleton variant="people" count={2} label="친구 정보를 불러오는 중" />}
  </section>;
}
