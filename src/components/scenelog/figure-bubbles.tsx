"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { FigureHeadArea } from "@/lib/figure-poster-hit";
import styles from "./figure-bubbles.module.css";

/** 화면에 들어온 뒤 생각 말풍선이 뜨기까지의 시간. */
const THOUGHT_DELAY_MS = 8_000;
/** 생각 말풍선을 보여주는 시간. 그 뒤에는 원래 말풍선으로 돌아간다. */
const THOUGHT_DURATION_MS = 10_000;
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
export function FigureBubbles({ head, stageWidth, stageHeight, hasTasteCards, speech, speechSeen, thoughtDue, onThoughtShown, onOpenTasteCards, onOpenRecommendations }: {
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
  const [thought, setThought] = useState<"waiting" | "showing" | "done">("waiting");
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused || thought === "done" || (thought === "waiting" && !thoughtDue)) return;
    const timer = window.setTimeout(() => {
      if (thought === "showing") { setThought("done"); return; }
      setThought("showing");
      onThoughtShown();
    }, thought === "showing" ? THOUGHT_DURATION_MS : THOUGHT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [thought, thoughtDue, isPaused, onThoughtShown]);

  const spot = placeBubble(head, stageWidth, stageHeight);
  const { placement } = spot;
  const bubblePosition = { "--bubble-left": `${spot.left}px`, "--bubble-top": `${spot.top}px`, "--bubble-width": `${spot.width}px` } as CSSProperties;
  const words = speech ?? (hasTasteCards
    ? { label: "내 취향 카드 보기", text: "내 머릿속이 궁금해요?", action: "눌러서 취향 보기" }
    : { label: "취향 카드 예시 보기", text: "기록이 쌓이면 알려줄게요", action: "눌러서 예시 보기" });

  // 키보드나 마우스로 말풍선을 보고 있는 동안에는 다른 말풍선으로 바꾸지 않는다.
  const pauseHandlers = {
    onPointerEnter: () => setIsPaused(true),
    onPointerLeave: () => setIsPaused(false),
    onFocus: () => setIsPaused(true),
    onBlur: () => setIsPaused(false),
  };

  if (thought === "showing") {
    return <button key="thought" type="button" className={`${styles.bubble} ${styles.thought}`} style={bubblePosition} data-placement={placement}
      aria-label="오늘 볼 영화를 내 취향으로 추천받기" onClick={() => { setThought("done"); setIsPaused(false); onOpenRecommendations(); }} {...pauseHandlers}>
      {/* 둥근 호를 이어 그린 구름. 늘어나도 선 굵기는 그대로다. */}
      <svg className={styles.cloud} viewBox="6 0 190 132" preserveAspectRatio="none" aria-hidden="true">
        <path vectorEffect="non-scaling-stroke" d="M30 46A22 22 0 0 1 62 26A33 31 0 0 1 122 22A26 26 0 0 1 167 41A25 25 0 0 1 178 81A23 23 0 0 1 148 107A28 26 0 0 1 96 111A28 26 0 0 1 46 104A21 21 0 0 1 22 80A21 21 0 0 1 30 46Z" />
      </svg>
      <span className={styles.thoughtText}>오늘은 뭐 보지…?</span>
      <span className={styles.action}>눌러서 추천받기</span>
      <span className={styles.thoughtTrail} aria-hidden="true"><i /><i /></span>
    </button>;
  }
  if (speechSeen) return null;
  return <button key="speech" type="button" className={`${styles.bubble} ${styles.speech}`} style={bubblePosition} data-placement={placement}
    aria-label={words.label} onClick={onOpenTasteCards} {...pauseHandlers}>
    <span>{words.text}</span>
    <span className={styles.action}>{words.action}</span>
  </button>;
}
