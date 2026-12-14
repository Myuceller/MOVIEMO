"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Box, X } from "lucide-react";
import type { FigureCard } from "@/lib/figure-cards";
import { TasteCardRail } from "./taste-card-rail";
import styles from "./glass-figure.module.css";

interface FigureHandle { destroy: () => void }
interface FigureOptions {
  accent: string;
  cards: FigureCard[];
  hint: boolean;
  onHeadTap: () => void;
}
declare global { interface Window { mountGlassFigure?: (stage: HTMLElement, options: FigureOptions) => FigureHandle | null } }

let figureScript: Promise<void> | undefined;
function loadFigureScript() {
  if (window.mountGlassFigure) return Promise.resolve();
  figureScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/glass-figure/glass-figure.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      figureScript = undefined;
      script.remove();
      reject(new Error("3D 그림을 불러오지 못했어요."));
    };
    document.head.appendChild(script);
  });
  return figureScript;
}

export function GlassFigure({ cards, onCardClick, preview }: { cards: FigureCard[]; onCardClick: (index: number) => void; preview: ReactNode }) {
  const [cardsOpen, setCardsOpen] = useState(false);
  const [sceneState, setSceneState] = useState<"still" | "loading" | "live" | "failed">("still");
  const stage = useRef<HTMLDivElement>(null);
  const figure = useRef<FigureHandle | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const deckId = useId();
  const openLabel = cards.length ? "내 취향 카드 보기" : "취향 카드 예시 보기";

  useEffect(() => {
    if (cardsOpen) closeButton.current?.focus({ preventScroll: true });
    else if (wasOpen.current) trigger.current?.focus({ preventScroll: true });
    wasOpen.current = cardsOpen;
  }, [cardsOpen]);

  useEffect(() => {
    const element = stage.current;
    if (sceneState !== "loading" || cardsOpen || !element) return;
    let cancelled = false;
    void loadFigureScript().then(() => {
      if (cancelled) return;
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      figure.current = window.mountGlassFigure?.(element, {
        accent, cards: [], hint: false, onHeadTap: () => setCardsOpen(true),
      }) ?? null;
      if (!figure.current) element.replaceChildren();
      setSceneState(figure.current ? "live" : "failed");
    }).catch(() => {
      if (!cancelled) setSceneState("failed");
    });
    return () => { cancelled = true; };
  }, [sceneState, cardsOpen]);

  useEffect(() => () => {
    figure.current?.destroy();
    figure.current = null;
  }, []);

  function toggleScene() {
    if (sceneState !== "live") {
      setSceneState("loading");
      return;
    }
    figure.current?.destroy();
    figure.current = null;
    setSceneState("still");
  }

  const sceneLabels = { still: "3D 켜기", loading: "3D 준비 중", live: "3D 끄기", failed: "3D 다시 시도" };
  return <div className={styles.wrap} onKeyDown={event => {
    if (cardsOpen && event.key === "Escape") {
      event.stopPropagation();
      setCardsOpen(false);
    }
  }}>
    <div className={styles.stage} data-cards-open={cardsOpen || undefined}>
      <div className={styles.poster} aria-hidden="true" />
      <div ref={stage} className={styles.scene} hidden={cardsOpen || sceneState === "still" || sceneState === "failed"} />
      {!cardsOpen && sceneState !== "live" && <button type="button" className={styles.head}
        tabIndex={-1} aria-label="그림을 눌러 취향 카드 열기" onClick={() => setCardsOpen(true)} />}
      {!cardsOpen && <button type="button" className={styles.sceneToggle} onClick={toggleScene}
        disabled={sceneState === "loading"} aria-pressed={sceneState === "live"}>
        <Box size={16} aria-hidden="true" />
        {sceneLabels[sceneState]}
      </button>}
      <div id={deckId} hidden={!cardsOpen} className={styles.deck}>
        {cardsOpen && <>
          <button ref={closeButton} data-taste-deck-close type="button" className={styles.close} onClick={() => setCardsOpen(false)}>
            <X size={18} />닫기
          </button>
          {cards.length ? <TasteCardRail cards={cards} onCardClick={onCardClick} onClose={() => setCardsOpen(false)} /> : <div className={styles.preview}>{preview}</div>}
        </>}
      </div>
    </div>
    {!cardsOpen && <button ref={trigger} type="button" className={styles.trigger}
      aria-controls={deckId} aria-expanded={false} onClick={() => setCardsOpen(true)}>{openLabel}</button>}
    {cardsOpen && cards.length > 0 && <p className={styles.hint}>카드를 누르면 자세히 볼 수 있어요</p>}
    {!cardsOpen && sceneState === "failed" && <p role="status" className={styles.hint}>3D 그림을 표시할 수 없어요.</p>}
  </div>;
}
