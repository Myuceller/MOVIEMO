import type { ReactNode } from "react";
import { Download, Printer, Volume2 } from "lucide-react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import { themes, type ThemeKey } from "@/lib/scene-model";
import { Segmented } from "./segmented";
import styles from "./moviemo.module.css";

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

interface PrintControls {
  title: string;
  mode: "rating" | "tier";
  theme: ThemeKey | "overall";
  sound: boolean;
  count: number;
  status: "idle" | "printing" | "done";
  saving: boolean;
  onTitleChange: (title: string) => void;
  onModeChange: (mode: "rating" | "tier") => void;
  onThemeChange: (theme: ThemeKey | "overall") => void;
  onSoundChange: (enabled: boolean) => void;
  onPrint: () => void;
  onSave: () => void;
}

const printLabels = {
  idle: "프린트 시작",
  printing: "장면을 인쇄하고 있어요…",
  done: "한 번 더 프린트",
};

/** Render the same form disabled while the archive or printer module loads. */
export function PrintSettings({ controls }: { controls?: PrintControls }) {
  const mode = controls?.mode ?? "rating";
  const status = controls?.status ?? "idle";
  const disabled = !controls || status === "printing";
  return (
    <aside className={styles.printSettings} aria-busy={!controls}>
      <span className={styles.eyebrow}>PRINT OPTIONS</span>
      <label>
        프린트 제목
        <input aria-label="프린트 제목" maxLength={36} value={controls?.title ?? ""} disabled={disabled}
          onChange={event => controls?.onTitleChange(event.target.value)} />
      </label>
      <div className={styles.fieldLabel}>어떻게 모아볼까요?</div>
      <Segmented
        label="모아보는 방식"
        disabled={disabled}
        items={[{ id: "rating", label: "별점순" }, { id: "tier", label: "티어별" }]}
        value={mode}
        onChange={id => controls?.onModeChange(id)}
      />
      <label>
        평가 기준
        <select aria-label="프린트 평가 기준" value={controls?.theme ?? "overall"} disabled={disabled || mode === "tier"}
          onChange={event => controls?.onThemeChange(event.target.value as ThemeKey | "overall")}>
          <option value="overall">전체 별점</option>
          {themes.map(theme => <option value={theme.key} key={theme.key}>{theme.label}</option>)}
        </select>
      </label>
      <p className={styles.helper}>
        {mode === "tier"
          ? "직접 정한 티어를 우선해요. 지정하지 않으면 S 4.5↑ · A 4.0↑ · B 3.0↑ · C 2.0↑ · D 2.0 미만으로 모아요."
          : "평가를 남긴 영화가 높은 점수부터 한 장에 담겨요."}
      </p>
      <label className={styles.checkLabel}>
        <input type="checkbox" disabled={!controls} checked={controls?.sound ?? true} onChange={event => controls?.onSoundChange(event.target.checked)} />
        <Volume2 size={16} />출력 완료 소리
      </label>
      <div className={styles.printSummary}><span>선택한 영화</span><strong>{controls?.count ?? "–"} FILMS</strong></div>
      <button type="button" className={styles.redButton} disabled={disabled || !controls?.count} onClick={controls?.onPrint}>
        <Printer size={18} />{printLabels[status]}
      </button>
      <button type="button" className={styles.outlineButton} disabled={status !== "done" || controls?.saving} onClick={controls?.onSave}>
        {controls?.saving
          ? <LoadingIndicator size="small" label="이미지 만드는 중…" />
          : <><Download size={17} />한 장의 PNG로 저장</>}
      </button>
    </aside>
  );
}
