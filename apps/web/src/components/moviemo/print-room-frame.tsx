import type { ReactNode } from "react";
import styles from "./workspace-shell.module.css";

export function PrintRoomFrame({ children }: { children: ReactNode }) {
  return (
    <section className={styles.pageSection}>
      <div className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>06 / THE PRINT ROOM</p>
          <h1>취향을 한 장에. <em>Print it.</em></h1>
          <p>모아둔 장면을 꺼내어, 나만의 영화 포스터로.</p>
        </div>
        <span className={styles.printEdition}>MOVIEMO<br /><strong>PRESS™</strong></span>
      </div>
      <div className={styles.printLayout}>{children}</div>
    </section>
  );
}
