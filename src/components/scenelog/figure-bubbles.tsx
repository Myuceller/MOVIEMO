"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { FigureHeadArea } from "@/lib/figure-poster-hit";
import styles from "./figure-bubbles.module.css";

/** 말하는 말풍선을 보여주는 시간. 그 뒤 생각 말풍선으로 바뀐다. */
const SPEECH_DURATION_MS = 9_000;
/** 생각 말풍선을 보여주는 시간. */
const THOUGHT_DURATION_MS = 7_000;
const BUBBLE_MAX_WIDTH_PX = 188;
const STAGE_PADDING_PX = 12;
/** 머리 위쪽에 이만큼의 공간이 없으면 말풍선을 머리 아래(목 옆)에 둔다. */
const MIN_SPACE_ABOVE_HEAD_PX = 104;

type BubbleKind = "speech" | "thought";

/**
 * 아바타 머리 옆에 뜨는 말풍선. 평소에는 취향 카드를 여는 말풍선을 보여주고,
 * 추천할 수 있을 때는 가끔 "오늘은 뭐 보지?" 생각 말풍선으로 바뀐다.
 */
export function FigureBubbles({ head, stageWidth, hasTasteCards, canRecommend, onOpenTasteCards, onOpenRecommendations }: {
  head: FigureHeadArea;
  stageWidth: number;
  hasTasteCards: boolean;
  canRecommend: boolean;
  onOpenTasteCards: () => void;
  onOpenRecommendations: () => void;
}) {
  const [bubbleKind, setBubbleKind] = useState<BubbleKind>("speech");
  const [isPaused, setIsPaused] = useState(false);
  const visibleKind: BubbleKind = canRecommend ? bubbleKind : "speech";

  useEffect(() => {
    if (!canRecommend || isPaused) return;
    const durationMs = bubbleKind === "speech" ? SPEECH_DURATION_MS : THOUGHT_DURATION_MS;
    const timer = window.setTimeout(() => {
      setBubbleKind(kind => kind === "speech" ? "thought" : "speech");
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [bubbleKind, canRecommend, isPaused]);

  const preferredLeft = head.centerX + head.diameter * 0.36;
  const maxLeft = stageWidth - Math.min(BUBBLE_MAX_WIDTH_PX, stageWidth * 0.56) - STAGE_PADDING_PX;
  const spaceAboveHead = head.centerY - head.diameter * 0.3;
  const placement = spaceAboveHead >= MIN_SPACE_ABOVE_HEAD_PX ? "above" : "below";
  const bubblePosition = {
    "--bubble-left": `${Math.max(STAGE_PADDING_PX, Math.min(preferredLeft, maxLeft))}px`,
    "--bubble-bottom": `${spaceAboveHead}px`,
    "--bubble-top": `${head.centerY + head.diameter * 0.52}px`,
    "--bubble-max-width": `${BUBBLE_MAX_WIDTH_PX}px`,
  } as CSSProperties;

  // 키보드나 마우스로 말풍선을 보고 있는 동안에는 다른 말풍선으로 바꾸지 않는다.
  const pauseHandlers = {
    onPointerEnter: () => setIsPaused(true),
    onPointerLeave: () => setIsPaused(false),
    onFocus: () => setIsPaused(true),
    onBlur: () => setIsPaused(false),
  };

  if (visibleKind === "thought") {
    return <button key="thought" type="button" className={`${styles.bubble} ${styles.thought}`} style={bubblePosition} data-placement={placement}
      aria-label="오늘 볼 영화를 내 취향으로 추천받기" onClick={onOpenRecommendations} {...pauseHandlers}>
      <span className={styles.thoughtText}>오늘은 뭐 보지…?</span>
      <span className={styles.action}>눌러서 추천받기</span>
      <span className={styles.thoughtTrail} aria-hidden="true"><i /><i /></span>
    </button>;
  }
  return <button key="speech" type="button" className={`${styles.bubble} ${styles.speech}`} style={bubblePosition} data-placement={placement}
    aria-label={hasTasteCards ? "내 취향 카드 보기" : "취향 카드 예시 보기"} onClick={onOpenTasteCards} {...pauseHandlers}>
    <span>{hasTasteCards ? "내 머릿속이 궁금해요?" : "기록이 쌓이면 알려줄게요"}</span>
    <span className={styles.action}>{hasTasteCards ? "눌러서 취향 보기" : "눌러서 예시 보기"}</span>
  </button>;
}
