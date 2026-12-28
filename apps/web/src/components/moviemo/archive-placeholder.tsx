import { readDiaryMonthFromUrl } from "@/lib/diary-navigation";
import { getTodayInSeoul } from "@/lib/scene-model";
import { readCollectionViewFromUrl } from "@/lib/collection-navigation";
import { collectionTabs } from "./collection-frame";
import { CollectionSkeleton, DiarySkeleton, PrintRoomSkeleton } from "./archive-skeletons";
import { RecommendationPageSkeleton } from "./recommendation-layout";
import app from "./workspace-shell.module.css";

interface ArchivePlaceholderProps {
  view: "diary" | "collection" | "print" | "themes";
  location?: URL | null;
  month?: string;
  collectionView?: string;
}

// 세션 확인 중에는 주소를 따르고, 기록을 불러오는 동안에는 현재 선택을 유지한다.
export function ArchivePlaceholder({ view, location, month, collectionView }: ArchivePlaceholderProps) {
  if (view === "diary") {
    const currentMonth = month ?? getTodayInSeoul().slice(0, 7);
    return <DiarySkeleton month={location ? readDiaryMonthFromUrl(location, currentMonth) : currentMonth} />;
  }
  if (view === "collection") {
    const selected = location
      ? readCollectionViewFromUrl(location, collectionTabs.map(tab => tab.id))
      : collectionView ?? "vhs";
    return <CollectionSkeleton view={selected} />;
  }
  if (view === "print") return <PrintRoomSkeleton />;
  return <section className={app.pageSection}><RecommendationPageSkeleton /></section>;
}
