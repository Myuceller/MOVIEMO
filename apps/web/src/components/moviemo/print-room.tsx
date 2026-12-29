"use client";

import { useI18n } from "@moviemo/i18n/client";
import Image from "next/image";

import { useEffect, useRef, useState } from "react";
import { Check, Download, Printer } from "lucide-react";
import { LoadingIndicator } from "@/components/ui/loading-indicator";
import type { ArchiveMovie as Movie } from "@/lib/archive-movies";
import type { FilmLog, ThemeKey } from "@/lib/scene-store";
import { exportPrintSheet, getPrintItems } from "@/lib/print-sheet";
import { Empty } from "./ui";
import { PrintRoomFrame } from "./print-room-frame";
import { PrintMachine, PrintPanel } from "./print-panel";
import styles from "./moviemo.module.css";

export function PrintRoom({ movies, logs, user, notify }: { movies: Movie[]; logs: FilmLog[]; user: string; notify: (message: string) => void }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"rating" | "tier">("rating");
  const [theme, setTheme] = useState<ThemeKey | "overall">("overall");
  const [title, setTitle] = useState("MY SCENE COLLECTION");
  const [status, setStatus] = useState<"idle" | "printing" | "done">("idle");
  const [sound, setSound] = useState(true);
  const [saving, setSaving] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const items = getPrintItems(movies, logs, theme, mode);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); void audio.current?.close(); }, []);
  function print() {
    if (!items.length || status === "printing") return;
    if (sound) { try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { /* Printing works even without audio support. */ } }
    setStatus("printing");
    timer.current = setTimeout(() => {
      setStatus("done");
      if (sound && audio.current) {
        const ctx = audio.current; const oscillator = ctx.createOscillator(); const gain = ctx.createGain();
        oscillator.type = "sine"; oscillator.frequency.setValueAtTime(1046.5, ctx.currentTime); oscillator.frequency.setValueAtTime(1568, ctx.currentTime + .12);
        gain.gain.setValueAtTime(.08, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .7);
        oscillator.connect(gain); gain.connect(ctx.destination); oscillator.start(); oscillator.stop(ctx.currentTime + .7);
      }
    }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 60 : 2900);
  }
  async function saveSheet() {
    setSaving(true);
    try {
      await exportPrintSheet(items, title || "MY SCENE COLLECTION", user, mode);
      notify(t("포스터가 담긴 PNG 한 장을 저장했어요."));
    } catch (error) {
      notify(error instanceof Error ? error.message : t("저장에 실패했어요. 다시 시도해 주세요."));
    } finally {
      setSaving(false);
    }
  }

  const printLabel = status === "done" ? t("한 번 더 프린트") : t("프린트 시작");
  return (
    <PrintRoomFrame>
      <PrintPanel controls={{
        title, mode, theme, sound, count: items.length, status,
        changeTitle(value) {
          setTitle(value);
          setStatus("idle");
        },
        changeMode(nextMode) {
          setMode(nextMode);
          if (nextMode === "tier") setTheme("overall");
          setStatus("idle");
        },
        changeTheme(value) {
          setTheme(value);
          setStatus("idle");
        },
        changeSound: setSound,
      }}>
        <button className={styles.redButton} disabled={!items.length || status === "printing"} onClick={print}>
          <Printer size={18} />{status === "printing" ? t("장면을 인쇄하고 있어요…") : printLabel}
        </button>
        <button className={styles.outlineButton} disabled={status !== "done" || saving} onClick={saveSheet}>
          {saving ? <LoadingIndicator size="small" label={t("이미지 만드는 중…")} /> : (
            <><Download size={17} />{t("한 장의 PNG로 저장")}</>
          )}
        </button>
      </PrintPanel>
      <div className={styles.printStage}>
        <PrintMachine status={status} />
        {items.length ? <div className={`${styles.paperWindow} ${status === "printing" ? styles.printing : ""} ${status === "idle" ? styles.paperIdle : ""}`}><div className={styles.printPaper}><div className={styles.sheetBrand}>Moviemo.<span>PERSONAL<br />FILM ARCHIVE</span></div><h2>{title || "MY SCENE COLLECTION"}</h2><div className={styles.sheetMeta}>{user.toUpperCase()} / {items.length} FILMS / {mode === "tier" ? "TIER EDITION" : "RATING EDITION"}</div>{items.map((item, i) => <div className={styles.printRow} key={item.movie.id}><b>{mode === "tier" ? item.tier : String(i + 1).padStart(2, "0")}</b><Image width={300} height={450} sizes="(max-width: 640px) 45vw, 240px" src={item.movie.poster} alt={t("{title} 포스터", { title: item.movie.title })} /><span><strong>{item.movie.title}</strong><small>{item.movie.year ?? t("개봉일 미정")} / {item.log.watchedOn || t("관람일 미정")}</small></span><em>{item.score?.toFixed(1) ?? "—"}</em></div>)}<div className={styles.sheetFooter}>COLLECT SCENES.<br />KEEP YOUR POINT OF VIEW.<span className={styles.barcode} /></div></div></div> : <Empty headingLevel={2} title={t("인쇄할 영화가 없어요")}>{t("먼저 이 기준으로 별점을 남겨주세요.")}</Empty>}
        <p className={styles.printStatus} role="status">{status === "done" ? <><Check size={16} />{t("출력 완료. 당신의 취향을 저장해 보세요.")}</> : status === "printing" ? t("잠시만요, 장면이 나오고 있어요.") : t("옵션을 고르고 프린트 버튼을 눌러보세요.")}</p>
      </div>
    </PrintRoomFrame>
  );
}
