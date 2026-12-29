"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { FigureHeadArea } from "@/lib/figure-poster-hit";
import { startVisibleFigureTimer } from "@/lib/figure-bubble-visibility";
import styles from "./figure-bubbles.module.css";

/** 화면에 들어온 뒤 생각 말풍선이 뜨기까지의 시간. */
const THOUGHT_DELAY_MS = 8_000;
/** 생각 말풍선을 보여주는 시간. 그 뒤에는 원래 말풍선으로 돌아간다. */
const THOUGHT_DURATION_MS = 10_000;
const MIN_VISIBLE_STAGE_RATIO = 0.01;
const MIN_VISIBLE_THOUGHT_RATIO = 0.5;
const BUBBLE_MAX_WIDTH_PX = 188;
const STAGE_PADDING_PX = 12;
/** 머리 옆에 이만큼의 폭이 남으면 입 옆에, 좁으면 어깨 아래에 둔다. */
const MIN_SIDE_WIDTH_PX = 150;
/** 얼굴과 말풍선 사이를 띄우는 꼬리 자리. */
const TAIL_GAP_PX = 28;
/** 좁은 화면에서 말풍선이 무대 밖으로 나가지 않게 남기는 아래 공간. */
const BUBBLE_ROOM_PX = 124;

/** 아바타가 말하는 것처럼 보이도록 입 높이를 기준으로 말풍선 자리를 정한다. */
export function placeBubble(head: FigureHeadArea, stageWidth: number, stageHeight: number) {
  const sideLeft = head.centerX + head.diameter * 0.5 + TAIL_GAP_PX;
  const sideWidth = stageWidth - sideLeft - STAGE_PADDING_PX;
  if (sideWidth >= MIN_SIDE_WIDTH_PX) {
    return { placement: "side" as const, left: sideLeft, top: head.centerY + head.diameter * 0.3 - 30, width: Math.min(BUBBLE_MAX_WIDTH_PX, sideWidth) };
  }
  const width = Math.min(BUBBLE_MAX_WIDTH_PX, stageWidth * 0.58);
  const left = Math.max(STAGE_PADDING_PX, Math.min(head.centerX + head.diameter * 0.16, stageWidth - width - STAGE_PADDING_PX));
  const top = Math.min(head.centerY + head.diameter * 1.05, stageHeight - BUBBLE_ROOM_PX);
  return { placement: "below" as const, left, top, width };
}

export type FigureSpeech = { label: string; text: string; action: string };

/**
 * 아바타 머리 옆에 뜨는 말풍선. 평소에는 취향 카드를 여는 말풍선을 보여주고,
 * 차례가 된 방문에서는 "오늘은 뭐 보지?" 생각 말풍선을 한 번 보여준다.
 */
export function FigureBubbles({ stageRef, head, stageWidth, stageHeight, hasTasteCards, speech, speechSeen, thoughtDue, onThoughtShown, onOpenTasteCards, onOpenRecommendations }: {
  stageRef: RefObject<HTMLDivElement | null>;
  head: FigureHeadArea;
  stageWidth: number;
  stageHeight: number;
  hasTasteCards: boolean;
  /** 카드가 아직 없는 기록자에게 보여줄 말. 없으면 기본 문구를 쓴다. */
  speech?: FigureSpeech;
  /** 이미 눌러 본 말풍선은 숨긴다. */
  speechSeen: boolean;
  /** 이번 방문에 생각 말풍선을 보여줄 차례인지. */
  thoughtDue: boolean;
  onThoughtShown: () => void;
  onOpenTasteCards: () => void;
  onOpenRecommendations: () => void;
}) {
  const { t } = useI18n();
  const [thought, setThought] = useState<"waiting" | "showing" | "done">("waiting");
  const [isPaused, setIsPaused] = useState(false);
  const thoughtButton = useRef<HTMLButtonElement>(null);
  const hasMarkedThought = useRef(false);

  const markThoughtVisible = useCallback(() => {
    if (hasMarkedThought.current) return;
    hasMarkedThought.current = true;
    onThoughtShown();
  }, [onThoughtShown]);

  useEffect(() => {
    if (thought === "done" || (thought === "waiting" && !thoughtDue)) return;

    if (thought === "waiting") {
      const stage = stageRef.current;
      if (!stage) return;
      return startVisibleFigureTimer(stage, {
        delayMs: THOUGHT_DELAY_MS,
        minimumVisibleRatio: MIN_VISIBLE_STAGE_RATIO,
        isPaused,
        onElapsed: () => setThought("showing"),
      });
    }

    const bubble = thoughtButton.current;
    if (!bubble) return;
    return startVisibleFigureTimer(bubble, {
      delayMs: THOUGHT_DURATION_MS,
      // 무대가 아니라 실제 추천 말풍선이 충분히 보인 뒤에만 열람 처리한다.
      minimumVisibleRatio: MIN_VISIBLE_THOUGHT_RATIO,
      isPaused,
      onVisible: markThoughtVisible,
      onElapsed: () => setThought("done"),
    });
  }, [thought, thoughtDue, isPaused, stageRef, markThoughtVisible]);

  function handleRecommendationClick() {
    markThoughtVisible();
    setThought("done");
    setIsPaused(false);
    onOpenRecommendations();
  }

  const spot = placeBubble(head, stageWidth, stageHeight);
  const { placement } = spot;
  const bubblePosition = { "--bubble-left": `${spot.left}px`, "--bubble-top": `${spot.top}px`, "--bubble-width": `${spot.width}px` } as CSSProperties;
  const words = speech ?? (hasTasteCards
    ? { label: t("내 취향 카드 보기"), text: t("내 머릿속이 궁금해요?"), action: t("눌러서 취향 보기") }
    : { label: t("취향 카드 예시 보기"), text: t("기록이 쌓이면 알려줄게요"), action: t("눌러서 예시 보기") });

  // 키보드나 마우스로 말풍선을 보고 있는 동안에는 다른 말풍선으로 바꾸지 않는다.
  const pauseHandlers = {
    onPointerEnter: () => setIsPaused(true),
    onPointerLeave: () => setIsPaused(false),
    onFocus: () => setIsPaused(true),
    onBlur: () => setIsPaused(false),
  };

  if (thought === "showing") {
    return <button ref={thoughtButton} key="thought" type="button" className={`${styles.bubble} ${styles.thought}`} style={bubblePosition} data-placement={placement}
      aria-label={t("오늘 볼 영화를 내 취향으로 추천받기")} onClick={handleRecommendationClick} {...pauseHandlers}>
      {/* 겹친 동그라미들이 구름 모양을 만든다. */}
      <span className={styles.puffs} aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /></span>
      <span className={styles.thoughtText}>{t("오늘은 뭐 보지…?")}</span>
      <span className={styles.action}>{t("눌러서 추천받기")}</span>
    </button>;
  }
  if (speechSeen) return null;
  return <button key="speech" type="button" className={`${styles.bubble} ${styles.speech}`} style={bubblePosition} data-placement={placement}
    aria-label={words.label} onClick={onOpenTasteCards} {...pauseHandlers}>
    <span>{words.text}</span>
    <span className={styles.action}>{words.action}</span>
  </button>;
}
