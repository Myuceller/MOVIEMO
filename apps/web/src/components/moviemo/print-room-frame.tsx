import { useI18n } from "@moviemo/i18n/client";
import type { ReactNode } from "react";
import styles from "./workspace-shell.module.css";

export function PrintRoomFrame({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <section className={styles.pageSection}>
      <div className={styles.pageHeading}>
        <div>
          <h1>{t("프린트룸")}</h1>
          <p>{t("내 기록으로 영화 포스터를 만들어요")}</p>
        </div>
        <span className={styles.printEdition}>MOVIEMO<br /><strong>PRESS™</strong></span>
      </div>
      <div className={styles.printLayout}>{children}</div>
    </section>
  );
}
