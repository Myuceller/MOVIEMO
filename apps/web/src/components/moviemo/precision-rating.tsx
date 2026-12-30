"use client";

import { defineMessage } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import { Star } from "lucide-react";
import { getPointerRating, getRatingGesture, roundRating } from "@/lib/rating-gesture";
import styles from "./precision-rating.module.css";

function caption(value: number) {
  if (value === 0) return defineMessage("나와는 맞지 않았어요");
  if (value < 2) return defineMessage("아쉬움이 남아요");
  if (value < 3) return defineMessage("괜찮았어요");
  if (value < 4) return defineMessage("좋았어요");
  if (value < 5) return defineMessage("오래 기억하고 싶어요");
  return defineMessage("나의 인생 영화");
}

type PrecisionRatingProps = {
  value: number;
  starsRef?: Ref<HTMLDivElement>;
  onChange: (value: number) => void;
  onAdjustingChange?: (isAdjusting: boolean) => void;
  label?: string;
  inline?: boolean;
  disabled?: boolean;
  unselected?: boolean;
};

type RatingPointer = {
  pointerId: number;
  clientX: number;
  clientY: number;
  bounds: DOMRect;
  isDragging: boolean;
};

export function PrecisionRating({
  value, starsRef, onChange, onAdjustingChange, label: inputLabel, inline = false, disabled = false, unselected = false,
}: PrecisionRatingProps) {
  const { t } = useI18n();
  const label = inputLabel ?? t("내 별점");
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [dragRating, setDragRating] = useState<number | null>(null);
  const [numberDraft, setNumberDraft] = useState<string | null>(null);
  const activePointer = useRef<RatingPointer | null>(null);
  const isUnrated = disabled || (unselected && dragRating === null);
  const displayedRating = isUnrated ? 0 : dragRating ?? value;
  const starRating = disabled ? 0 : hoverRating ?? displayedRating;
  const hoveredStar = disabled || hoverRating === null ? null : Math.max(1, Math.ceil(hoverRating));

  function adjustRating(nextRating: number) {
    if (!Number.isFinite(nextRating)) return;
    setHoverRating(null);
    onChange(roundRating(nextRating));
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0 || activePointer.current) return;
    const { pointerId, clientX, clientY, currentTarget } = event;
    const bounds = currentTarget.getBoundingClientRect();
    const isDragging = event.pointerType === "mouse";
    activePointer.current = { pointerId, clientX, clientY, bounds, isDragging };
    setHoverRating(null);
    setNumberDraft(null);
    onAdjustingChange?.(true);
    // 터치는 스크롤 방향을 알기 전까지 기존 점수를 표시한다.
    if (isDragging) setDragRating(getPointerRating(clientX, bounds));
    try {
      currentTarget.setPointerCapture(pointerId);
    } catch {
      // 캡처가 불가능하면 별점 영역을 벗어날 때 조작을 취소한다.
    }
  }

  function finishPointer(event: PointerEvent<HTMLDivElement>) {
    if (activePointer.current?.pointerId !== event.pointerId) return;
    activePointer.current = null;
    setDragRating(null);
    onAdjustingChange?.(false);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const pointer = activePointer.current;
    if (!pointer) {
      if (event.pointerType === "mouse" && !disabled) {
        setHoverRating(getPointerRating(event.clientX, event.currentTarget.getBoundingClientRect()));
      }
      return;
    }
    if (pointer.pointerId !== event.pointerId) return;
    if (!pointer.isDragging) {
      const gesture = getRatingGesture(pointer, event);
      if (gesture === "scroll") return finishPointer(event);
      if (gesture === "tap") return;
      pointer.isDragging = true;
    }
    setDragRating(getPointerRating(event.clientX, pointer.bounds));
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const pointer = activePointer.current;
    if (pointer?.pointerId !== event.pointerId) return;
    const gesture = pointer.isDragging ? "drag" : getRatingGesture(pointer, event);
    finishPointer(event);
    if (disabled || gesture === "scroll") return;
    const clientX = gesture === "tap" ? pointer.clientX : event.clientX;
    const rating = getPointerRating(clientX, pointer.bounds);
    if (rating !== null) onChange(rating);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const ratings: Record<string, number> = {
      ArrowRight: value + 0.1, ArrowUp: value + 0.1,
      ArrowLeft: value - 0.1, ArrowDown: value - 0.1,
      PageUp: value + 0.5, PageDown: value - 0.5, Home: 0, End: 5,
    };
    if (Object.hasOwn(ratings, event.key)) {
      event.preventDefault();
      adjustRating(ratings[event.key]);
    }
  }

  const stars = (
    <div
      ref={starsRef}
      className={styles.stars}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={5}
      aria-valuenow={displayedRating}
      aria-valuetext={isUnrated ? t("평가 전") : t("{rating}점", { rating: displayedRating.toFixed(1) })}
      aria-disabled={disabled || undefined}
      data-dragging={dragRating !== null || undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={finishPointer}
      onLostPointerCapture={finishPointer}
      onPointerLeave={event => {
        setHoverRating(null);
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) finishPointer(event);
      }}
      onKeyDown={handleKeyDown}
    >
      {[1, 2, 3, 4, 5].map(star => (
        <span className={styles.star} key={star} data-hovered={star === hoveredStar || undefined}>
          <Star className={styles.outline} fill="currentColor" strokeWidth={0} />
          <span style={{ clipPath: `inset(0 ${100 - Math.max(0, Math.min(1, starRating - star + 1)) * 100}% 0 0)` }}>
            <Star fill="currentColor" strokeWidth={0} />
          </span>
        </span>
      ))}
    </div>
  );

  const numberInput = (
    <input
      className={inline ? styles.value : undefined}
      aria-label={t("{label} 숫자 입력", { label })}
      data-display
      type="number"
      min="0"
      max="5"
      step="0.1"
      inputMode="decimal"
      disabled={disabled}
      value={numberDraft ?? displayedRating.toFixed(1)}
      placeholder="—"
      onFocus={event => {
        setNumberDraft(displayedRating.toFixed(1));
        if (inline) event.currentTarget.select();
      }}
      onChange={event => {
        setNumberDraft(event.target.value);
        if (event.target.value !== "") adjustRating(event.target.valueAsNumber);
      }}
      onKeyDown={event => {
        // Enter는 숫자 입력만 마치고 전체 기록을 제출하지 않는다.
        if (event.key !== "Enter") return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
      onBlur={() => setNumberDraft(null)}
    />
  );

  if (inline) {
    return <div className={`${styles.inline} ${disabled ? styles.disabled : ""}`}>{stars}{numberInput}</div>;
  }
  let ratingCaption = t(caption(starRating));
  if (disabled) ratingCaption = t("별점은 천천히 남겨도 좋아요");
  else if (isUnrated && hoverRating === null) ratingCaption = t("아직 별점을 남기지 않았어요");

  return (
    <div className={`${styles.control} ${disabled ? styles.disabled : ""}`}>
      <div className={styles.readout}>
        <label className={styles.number}>{numberInput}<span>/ 5</span></label>
        <span className={styles.caption}>{ratingCaption}</span>
      </div>
      {stars}
      <div className={styles.fine}>
        <button type="button" className={styles.zero} disabled={disabled} onClick={() => adjustRating(0)}>{t("0점")}</button>
      </div>
    </div>
  );
}
