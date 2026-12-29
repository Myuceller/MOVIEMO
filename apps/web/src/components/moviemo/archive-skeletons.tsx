import { useI18n } from "@moviemo/i18n/client";
import { ChevronDown, Download, Printer, Search } from "lucide-react";
import dynamic from "next/dynamic";
import { CalendarGrid } from "./calendar-grid";
import { CollectionFrame } from "./collection-frame";
import { DiaryPage } from "./diary-page";
import { PrintMachine, PrintPanel } from "./print-panel";
import { PrintRoomFrame } from "./print-room-frame";
import app from "./moviemo.module.css";
import archive from "./collection-views.module.css";
import strip from "./tool-strip.module.css";
import styles from "./archive-skeletons.module.css";

// 리스트와 티어표의 카드 스타일은 해당 하위 탭의 로딩 화면부터 사용한다.
export const FilmListsSkeleton = dynamic(() => import("./list-loading").then(module => module.FilmListsSkeleton));
export const TierListsSkeleton = dynamic(() => import("./list-loading").then(module => module.TierListsSkeleton));

export function DiarySkeleton({ month }: { month: string }) {
  const { t } = useI18n();
  return (
    <DiaryPage month={month}>
      <span className="sr-only" role="status">{t("관람 기록을 불러오고 있어요.")}</span>
      <CalendarGrid month={month} />
    </DiaryPage>
  );
}

export function PrintRoomSkeleton() {
  const { t } = useI18n();
  return (
    <PrintRoomFrame>
      <div role="status">
        <span className="sr-only">{t("프린트룸을 불러오고 있어요.")}</span>
        <PrintPanel>
          <button className={app.redButton} disabled><Printer size={17} />{t("프린트 시작")}</button>
          <button className={app.outlineButton} disabled><Download size={17} />{t("한 장의 PNG로 저장")}</button>
        </PrintPanel>
      </div>
      <div className={app.printStage} aria-hidden="true">
        <PrintMachine />
        <div className={`${app.paperWindow} ${app.paperIdle}`}>
          <div className={app.printPaper}>
            <div className={styles.paperHeader} />
            <div className={styles.paperRow} />
            <div className={styles.paperRow} />
          </div>
        </div>
        <p className={app.printStatus}>{t("옵션을 고르고 프린트 버튼을 눌러보세요.")}</p>
      </div>
    </PrintRoomFrame>
  );
}

export function CollectionSkeleton({ view }: { view: string }) {
  return (
    <CollectionFrame view={view}>
      {view === "lists" ? <FilmListsSkeleton /> : view === "tier" ? <TierListsSkeleton /> : <VhsArchiveSkeleton />}
    </CollectionFrame>
  );
}

function PendingFilter({ label }: { label: string }) {
  return (
    <div className={strip.popWrap}>
      <button className={strip.popButton} disabled><span>{label}</span><ChevronDown size={18} /></button>
    </div>
  );
}

export function VhsArchiveSkeleton() {
  const { t } = useI18n();
  return (
    <div role="status">
      <span className="sr-only">{t("영화 기록을 불러오고 있어요.")}</span>
      <div aria-hidden="true" inert>
        <div className={archive.search}>
          <Search size={18} /><span className={styles.searchHint}>{t("영화 제목, 장르, 감상 검색")}</span>
        </div>
        <div className={strip.controls}>
          <PendingFilter label={t("본 날짜 순")} />
          <button className={strip.toggle} disabled>{t("다시 본 영화")} <b>…</b></button>
          <PendingFilter label={t("10편씩")} />
        </div>
        <p className={archive.resultCount}>{t("전체 …편")}</p>
        <section className={archive.group}>
          <div className={archive.month}><span className={styles.month} /><span>{t("…편")}</span></div>
          {Array.from({ length: 4 }, (_, index) => (
            <div className={archive.row} key={index}>
              <span className={styles.day} />
              <span className={archive.poster} />
              <div className={archive.body}>
                <span className={styles.title} />
                <span className={styles.meta} />
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
