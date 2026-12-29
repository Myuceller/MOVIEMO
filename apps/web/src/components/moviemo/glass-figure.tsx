"use client";

import { useI18n } from "@moviemo/i18n/client";
import { trackFeature } from "@/lib/analytics/events";

import { useCallback, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import type { FigureCard } from "@/lib/figure-cards";
import { getFigureHeadArea, getFigurePosterHit } from "@/lib/figure-poster-hit";
import {
  getFigureBubbleStorageKeys,
  getFigureSpeechSignature,
  readFigureBubbleSeen,
  removeLegacyFigureBubbleSeen,
  saveFigureBubbleSeen,
} from "@/lib/figure-bubble-storage";
import { FigureBubbles, type FigureSpeech } from "./figure-bubbles";
import { formatThoughtSeen, isThoughtDue, markThought, parseThoughtSeen, thoughtSlot } from "@/lib/thought-bubble";
import { TasteCardRail } from "./taste-card-rail";
import styles from "./glass-figure.module.css";

interface FigureHandle {
  destroy: () => void;
  tapGlasses: (timeMs: number) => void;
  tapBackground: (clientX: number, clientY: number) => void;
}
interface FigureOptions {
  poster: HTMLElement;
  accent: string;
  cards: FigureCard[];
  hint: boolean;
  onHeadTap: () => void;
  onGlassesTap: () => void;
  onFirstDraw: () => void;
  onContextLost: () => void;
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

export function GlassFigure({ userId, cards, onCardClick, preview, canRecommend = false, onOpenRecommendations, speech, isSessionChecking }: {
  userId: string | null;
  cards: FigureCard[];
  onCardClick?: (index: number) => void;
  preview: ReactNode;
  /** 취향을 바탕으로 영화를 추천할 수 있으면 가끔 생각 말풍선을 띄운다. */
  canRecommend?: boolean;
  onOpenRecommendations?: () => void;
  /** 카드가 없는 기록자에게 말풍선이 할 말. */
  speech?: FigureSpeech;
  isSessionChecking: boolean;
}) {
  const { t } = useI18n();
  const [deckState, setDeckState] = useState<"closed" | "open" | "closing">("closed");
  const cardsOpen = deckState !== "closed";
  const isClosing = deckState === "closing";
  const { speech: speechStorageKey, thought: thoughtStorageKey } = getFigureBubbleStorageKeys(userId);
  const speechSignature = getFigureSpeechSignature(cards.length, speech?.text);
  const [seenSpeech, setSeenSpeech] = useState(() => readFigureBubbleSeen(speechStorageKey));
  const [slot] = useState(() => thoughtSlot(new Date()));
  const [seenThought, setSeenThought] = useState(() => parseThoughtSeen(readFigureBubbleSeen(thoughtStorageKey)));
  const hasRecommendations = canRecommend && Boolean(onOpenRecommendations);
  const markThoughtShown = useCallback(() => {
    const nextSeenThought = markThought(slot, parseThoughtSeen(readFigureBubbleSeen(thoughtStorageKey)));
    saveFigureBubbleSeen(thoughtStorageKey, formatThoughtSeen(nextSeenThought));
    setSeenThought(nextSeenThought);
  }, [slot, thoughtStorageKey]);
  // 말풍선, 머리, 아래 글자 중 어느 쪽으로 열었든 본 것으로 친다.
  if (cardsOpen && seenSpeech !== speechSignature) setSeenSpeech(speechSignature);
  useEffect(removeLegacyFigureBubbleSeen, []);
  useEffect(() => {
    if (seenSpeech) saveFigureBubbleSeen(speechStorageKey, seenSpeech);
  }, [seenSpeech, speechStorageKey]);
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);
  const [sceneState, setSceneState] = useState<"poster" | "live" | "failed">("poster");
  const poster = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const stageFrame = useRef<HTMLDivElement>(null);
  const figure = useRef<FigureHandle | null>(null);
  const mountGeneration = useRef(0);
  const queuedGlassesTaps = useRef<number[]>([]);
  const posterPress = useRef<{ x: number; y: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  const deckId = useId();

  function closeDeck() {
    const element = deck.current;
    if (isClosing) return;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDeckState("closed");
      return;
    }
    const exit = element.animate([{ opacity: getComputedStyle(element).opacity }, { opacity: 0 }], {
      duration: 160, easing: "ease-in",
    });
    setDeckState("closing");
    exit.onfinish = exit.oncancel = () => setDeckState("closed");
  }

  useEffect(() => {
    if (cardsOpen) closeButton.current?.focus({ preventScroll: true });
    else if (wasOpen.current && document.activeElement === document.body) {
      trigger.current?.focus({ preventScroll: true });
    }
    if (cardsOpen && !wasOpen.current) trackFeature("taste_deck_opened");
    wasOpen.current = cardsOpen;
  }, [cardsOpen]);

  useEffect(() => {
    const element = stage.current;
    const restingPoster = poster.current;
    if (!element || !restingPoster || isSessionChecking || cardsOpen || sceneState !== "poster" || figure.current) return;
    let disposed = false;
    let visible = typeof IntersectionObserver === "undefined";
    let observer: IntersectionObserver | undefined;

    function showFallback() {
      mountGeneration.current += 1;
      observer?.disconnect();
      figure.current?.destroy();
      figure.current = null;
      element?.replaceChildren();
      queuedGlassesTaps.current = [];
      setSceneState("failed");
    }

    const mountVisibleFigure = async () => {
      if (!visible || document.hidden || disposed || figure.current) return;
      try {
        await loadFigureScript();
        if (disposed || !visible || document.hidden || element.hidden || figure.current) return;
        const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
        const generation = ++mountGeneration.current;
        const isCurrentMount = () => mountGeneration.current === generation;
        const handle = window.mountGlassFigure?.(element, {
          poster: restingPoster, accent, cards: [], hint: false,
          onGlassesTap: () => { if (isCurrentMount()) trackFeature("glasses_clicked"); },
          onHeadTap: () => { if (isCurrentMount()) setDeckState("open"); },
          onFirstDraw: () => { if (isCurrentMount()) setSceneState("live"); },
          onContextLost: () => { if (isCurrentMount()) showFallback(); },
        });
        if (!isCurrentMount()) {
          handle?.destroy();
          return;
        }
        if (!handle) {
          showFallback();
          return;
        }
        figure.current = handle;
        observer?.disconnect();
        for (const timeMs of queuedGlassesTaps.current) handle.tapGlasses(timeMs);
        queuedGlassesTaps.current = [];
      } catch {
        if (!disposed) showFallback();
      }
    };

    if (typeof IntersectionObserver === "undefined") {
      void mountVisibleFigure();
    } else {
      observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) void mountVisibleFigure();
      });
      observer.observe(element);
    }
    document.addEventListener("visibilitychange", mountVisibleFigure);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", mountVisibleFigure);
      observer?.disconnect();
    };
  }, [cardsOpen, sceneState, isSessionChecking]);

  useEffect(() => {
    const element = stageFrame.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setStageSize(size => size?.width === width && size.height === height ? size : { width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => {
    mountGeneration.current += 1;
    figure.current?.destroy();
    figure.current = null;
  }, []);

  function handlePosterClick(event: MouseEvent<HTMLDivElement>) {
    const start = posterPress.current;
    posterPress.current = null;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const hit = getFigurePosterHit(bounds, event.clientX - bounds.left, event.clientY - bounds.top);
    if (hit === "head") {
      setDeckState("open");
    } else if (hit === "glasses" && sceneState !== "failed") {
      trackFeature("glasses_clicked");
      const timeMs = performance.now();
      if (figure.current) figure.current.tapGlasses(timeMs);
      else queuedGlassesTaps.current = [...queuedGlassesTaps.current.slice(-2), timeMs];
    } else if (!hit) {
      figure.current?.tapBackground(event.clientX, event.clientY);
    }
  }

  return <div className={styles.wrap} onKeyDown={event => {
    if (cardsOpen && event.key === "Escape") {
      event.stopPropagation();
      closeDeck();
    }
  }}>
    <div ref={stageFrame} className={styles.stage} data-cards-open={cardsOpen || undefined}>
      <div ref={poster} className={styles.poster} aria-hidden="true"
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          posterPress.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const start = posterPress.current;
          if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
            posterPress.current = null;
          }
        }}
        onPointerCancel={() => { posterPress.current = null; }}
        onClick={handlePosterClick}
      />
      <div ref={stage} className={styles.scene} data-live={sceneState === "live" || undefined} hidden={cardsOpen} />
      {!cardsOpen && stageSize && <FigureBubbles stageRef={stageFrame} head={getFigureHeadArea(stageSize)} stageWidth={stageSize.width} stageHeight={stageSize.height}
        hasTasteCards={cards.length > 0} speech={speech} speechSeen={seenSpeech === speechSignature}
        thoughtDue={hasRecommendations && isThoughtDue(slot, seenThought)} onThoughtShown={markThoughtShown}
        onOpenTasteCards={() => setDeckState("open")} onOpenRecommendations={() => onOpenRecommendations?.()} />}
      <div ref={deck} id={deckId} hidden={!cardsOpen} className={styles.deck} inert={isClosing}>
        {cardsOpen && <>
          <button ref={closeButton} data-taste-deck-close type="button" className={styles.close} onClick={closeDeck}>
            <X size={18} />{t("닫기")}
          </button>
          {cards.length && onCardClick ? <TasteCardRail cards={cards} onCardClick={onCardClick} onClose={closeDeck} /> : <div className={styles.preview}>{preview}</div>}
        </>}
      </div>
    </div>
    {!cardsOpen && <button ref={trigger} type="button" className={styles.trigger}
      aria-controls={deckId} aria-expanded={false} onClick={() => setDeckState("open")}>{t("머리를 콕 눌러도 돼요. 안 아파요")}</button>}
    {cardsOpen && cards.length > 0 && <p className={styles.hint}>{t("카드를 누르면 자세히 볼 수 있어요")}</p>}
    {!cardsOpen && sceneState === "failed" && <p role="status" className={styles.hint}>{t("3D 그림을 표시할 수 없어요.")}</p>}
  </div>;
}
