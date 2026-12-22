import { ChevronDown, Search } from "lucide-react";
import { ContentSkeleton } from "@/components/ui/content-skeleton";
import { FilmListsHeader, ListLoading } from "./list-loading";
import { PrintRoomFrame, PrintSettings } from "./print-room-frame";
import app from "./moviemo.module.css";
import archive from "./collection-views.module.css";
import lists from "./film-lists.module.css";
import tiers from "./topic-tier-lists.module.css";
import strip from "./tool-strip.module.css";
import styles from "./archive-skeletons.module.css";

export function PrintRoomSkeleton() {
  return (
    <PrintRoomFrame>
      <PrintSettings />
      <div className={app.printStage} role="status">
        <span className="sr-only">프린트룸을 불러오고 있어요.</span>
        <span className={app.machineCaption} aria-hidden="true">MOVIEMO PERSONAL PRINTER / MODEL 001</span>
        <span className={styles.printer} />
        <span className={styles.sheet} />
      </div>
    </PrintRoomFrame>
  );
}

export function VhsArchiveSkeleton() {
  return <div role="status">
    <span className="sr-only">영화 기록을 불러오고 있어요.</span>
    <div aria-hidden="true">
      <div className={archive.search}><Search size={18} /><span className={styles.line} /></div>
      <div className={strip.controls}>
        <div className={strip.popWrap}><button type="button" disabled className={strip.popButton}><span>본 날짜 순</span><ChevronDown size={18} /></button></div>
        <button type="button" className={strip.toggle} disabled>다시 본 영화 <b>–</b></button>
        <div className={strip.popWrap}><button type="button" disabled className={strip.popButton}><span>10편씩</span><ChevronDown size={18} /></button></div>
      </div>
      <p className={archive.resultCount}><span className={styles.shortLine} /></p>
      <div className={archive.group}>
        <div className={archive.month}><i className={styles.pendingMonth} /></div>
        {[0, 1, 2].map(index => <div className={archive.row} key={index}>
          <span className={styles.shortLine} />
          <span className={archive.poster} />
          <span className={styles.line} />
        </div>)}
      </div>
    </div>
  </div>;
}

export function FilmListsSkeleton() {
  return <div className={lists.root}>
    <FilmListsHeader />
    <ListLoading />
  </div>;
}

export function TierListsSkeleton() {
  return <div className={tiers.root}>
    <div className={tiers.heading}><h2>내 티어표</h2></div>
    <ContentSkeleton variant="groups" count={3} label="티어표 목록을 불러오는 중" />
  </div>;
}
