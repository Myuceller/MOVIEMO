import type { CSSProperties, Ref } from "react";
import { ArrowLeft } from "lucide-react";
import type { GroupSection } from "@/lib/group-navigation";
import styles from "./group-detail.module.css";

const tabs: { id: GroupSection; label: string }[] = [
  { id: "polls", label: "투표" },
  { id: "recommendation", label: "추천" },
  { id: "watched", label: "함께 봄" },
  { id: "lists", label: "리스트" },
];

export function GroupBackButton({ onBack }: { onBack?: () => void }) {
  return (
    <div className={styles.top}>
      <button type="button" className={styles.back} onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> 그룹
      </button>
    </div>
  );
}

interface GroupTabsProps {
  section: GroupSection;
  tabBarRef?: Ref<HTMLDivElement>;
  hasPollToVote?: boolean;
  onSelect?: (section: GroupSection) => void;
}

export function GroupTabs({ section, tabBarRef, hasPollToVote, onSelect }: GroupTabsProps) {
  const selectedIndex = tabs.findIndex((tab) => tab.id === section);
  return (
    <div ref={tabBarRef} className={styles.tabs} role="group" aria-label="그룹 화면 메뉴">
      {tabs.map((tab) => {
        const showsDot = tab.id === "polls" && hasPollToVote;
        return <button type="button" key={tab.id} aria-pressed={section === tab.id}
          aria-label={showsDot ? "투표, 아직 안 한 투표 있음" : undefined} onClick={onSelect && (() => onSelect(tab.id))}>
          {tab.label}
          {showsDot && <i className={styles.dot} aria-hidden="true" />}
        </button>;
      })}
      <i className={styles.tabLine} style={{ "--tab-index": selectedIndex } as CSSProperties} aria-hidden="true" />
    </div>
  );
}
