import { useI18n } from "@moviemo/i18n/client";
import type { ReactNode } from "react";
import { Volume2 } from "lucide-react";
import { themes, type ThemeKey } from "@/lib/scene-model";
import { Segmented } from "./segmented";
import styles from "./moviemo.module.css";

type PrintMode = "rating" | "tier";
type PrintTheme = ThemeKey | "overall";
type PrintStatus = "idle" | "printing" | "done";

interface PrintControls {
  title: string;
  mode: PrintMode;
  theme: PrintTheme;
  sound: boolean;
  count: number;
  status: PrintStatus;
  changeTitle: (title: string) => void;
  changeMode: (mode: PrintMode) => void;
  changeTheme: (theme: PrintTheme) => void;
  changeSound: (enabled: boolean) => void;
}

export function PrintPanel({ controls, children }: { controls?: PrintControls; children: ReactNode }) {
  const { t } = useI18n();
  const disabled = !controls || controls.status === "printing";
  const isTier = controls?.mode === "tier";
  return (
    <aside className={styles.printSettings} inert={!controls} aria-hidden={!controls}>
      <span className={styles.eyebrow}>PRINT OPTIONS</span>
      <label>{t("프린트 제목")}<input aria-label={controls ? t("프린트 제목") : undefined} value={controls?.title ?? ""}
          maxLength={36} onChange={event => controls?.changeTitle(event.target.value)} disabled={disabled} />
      </label>
      <div className={styles.fieldLabel}>{t("어떻게 모아볼까요?")}</div>
      <Segmented<PrintMode>
        label={t("모아보는 방식")}
        disabled={disabled}
        items={[{ id: "rating", label: t("별점순") }, { id: "tier", label: t("티어별") }]}
        value={controls?.mode ?? "rating"}
        onChange={mode => controls?.changeMode(mode)}
      />
      <label>{t("평가 기준")}<select
          aria-label={t("프린트 평가 기준")}
          value={controls?.theme ?? "overall"}
          disabled={disabled || isTier}
          onChange={event => controls?.changeTheme(event.target.value as PrintTheme)}
        >
          <option value="overall">{t("전체 별점")}</option>
          {themes.map(theme => <option value={theme.key} key={theme.key}>{t(theme.label)}</option>)}
        </select>
      </label>
      <p className={styles.helper}>
        {isTier
          ? t("직접 정한 티어를 우선해요. 지정하지 않으면 S 4.5↑ · A 4.0↑ · B 3.0↑ · C 2.0↑ · D 2.0 미만으로 모아요.")
          : t("평가를 남긴 영화가 높은 점수부터 한 장에 담겨요.")}
      </p>
      <label className={styles.checkLabel}>
        <input type="checkbox" checked={controls?.sound ?? true} disabled={!controls}
          onChange={event => controls?.changeSound(event.target.checked)} />
        <Volume2 size={16} />{t("출력 완료 소리")}
      </label>
      <div className={styles.printSummary}>
        <span>{t("선택한 영화")}</span><strong>{controls?.count ?? "…"} FILMS</strong>
      </div>
      {children}
    </aside>
  );
}

const printerMessages = { idle: "READY TO PRINT", printing: "PRINTING...", done: "PRINT COMPLETE" };

export function PrintMachine({ status }: { status?: PrintStatus | "preview" }) {
  return (
    <>
      <span className={styles.machineCaption}>MOVIEMO PERSONAL PRINTER / MODEL 001</span>
      <div className={styles.printer}>
        <div className={styles.printerFeeder}><div /></div>
        <div className={styles.printerTop}>
          <strong>Moviemo</strong>
          <div className={styles.printerDisplay}>
            <i className={status === "printing" ? styles.blink : undefined} />
            {status === "preview" && "PREVIEW"}
            {status !== "preview" && (status ? printerMessages[status] : "LOADING…")}
          </div>
        </div>
        <div className={styles.printerVents} />
        <div className={styles.printerFront}><span>SL—001</span><div><i /><i /><b /></div></div>
        <div className={styles.printerSlot} />
      </div>
    </>
  );
}
