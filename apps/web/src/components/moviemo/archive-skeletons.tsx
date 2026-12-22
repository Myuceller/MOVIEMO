import { PrintRoomFrame } from "./print-room-frame";
import app from "./workspace-shell.module.css";
import styles from "./archive-skeletons.module.css";

export function PrintRoomSkeleton() {
  return (
    <PrintRoomFrame>
      <div className={app.printSettings} role="status">
        <span className="sr-only">프린트룸을 불러오고 있어요.</span>
        <span className={styles.label} />
        <span className={styles.field} />
        <span className={styles.field} />
        <span className={styles.field} />
        <span className={styles.label} />
        <span className={styles.label} />
        <span className={app.printSummary}><span className={styles.label} /></span>
        <span className={app.outlineButton} />
        <span className={app.outlineButton} />
      </div>
      <div className={app.printStage} aria-hidden="true">
        <span className={app.machineCaption}>MOVIEMO PERSONAL PRINTER / MODEL 001</span>
        <span className={styles.printer} />
        <span className={styles.sheet} />
      </div>
    </PrintRoomFrame>
  );
}

export function CollectionSkeleton() {
  return (
    <section className={app.pageSection}>
      <div className={app.pageHeading}>
        <div>
          <p className={app.eyebrow} aria-hidden="true"><span className={styles.label} /></p>
          <h1>나의 영화 <em>컬렉션.</em></h1>
          <p aria-hidden="true"><span className={styles.description} /></p>
        </div>
      </div>
      <div className={app.collectionToolbar} aria-hidden="true">
        <span className={styles.tabs} />
      </div>
      <VhsArchiveSkeleton />
    </section>
  );
}

export function VhsArchiveSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">영화 기록을 불러오고 있어요.</span>
      <div className={styles.filters} aria-hidden="true">
        <span className={styles.label} />
        <span className={styles.tabs} />
        <span className={styles.label} />
      </div>
      <div className={styles.records} aria-hidden="true">
        <span /><span /><span />
      </div>
    </div>
  );
}
