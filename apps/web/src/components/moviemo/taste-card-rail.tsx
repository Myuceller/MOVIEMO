"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useRef, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { FigureCard } from "@/lib/figure-cards";
import styles from "./glass-figure.module.css";

interface MouseDrag {
  pointerId: number;
  startX: number;
  startLeft: number;
}

export function TasteCardRail({ cards, onCardClick, onClose }: {
  cards: FigureCard[];
  onCardClick: (index: number) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const rail = useRef<HTMLDivElement>(null);
  const mouseDrag = useRef<MouseDrag | null>(null);
  const suppressClick = useRef(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  function pageCards(direction: number) {
    const element = rail.current;
    if (!element) return;
    const buttons = Array.from(element.querySelectorAll<HTMLButtonElement>("[data-taste-card]"));
    const center = element.getBoundingClientRect().left + element.clientWidth / 2;
    const distances = buttons.map(button => {
      const rect = button.getBoundingClientRect();
      return Math.abs(rect.left + rect.width / 2 - center);
    });
    const current = distances.indexOf(Math.min(...distances));
    const next = (current + direction + buttons.length) % buttons.length;
    const target = buttons[next];
    if (!target) return;
    element.scrollBy({
      left: target.offsetLeft + target.offsetWidth / 2 - element.scrollLeft - element.clientWidth / 2,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    if (element.contains(document.activeElement)) target.focus({ preventScroll: true });
  }

  function finishMouseDrag(event: PointerEvent<HTMLDivElement>) {
    if (mouseDrag.current?.pointerId !== event.pointerId) return;
    mouseDrag.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return <>
    <div ref={rail} className={styles.rail} role="group" aria-label={t("취향 카드 목록")}
      onKeyDown={event => {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          pageCards(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
      onPointerDown={event => {
        suppressClick.current = false;
        if (!event.isPrimary || event.pointerType !== "mouse" || event.button !== 0) return;
        mouseDrag.current = { pointerId: event.pointerId, startX: event.clientX, startLeft: event.currentTarget.scrollLeft };
      }}
      onPointerMove={event => {
        const drag = mouseDrag.current;
        if (drag?.pointerId !== event.pointerId) return;
        if (!(event.buttons & 1)) { finishMouseDrag(event); return; }
        const delta = event.clientX - drag.startX;
        if (!suppressClick.current && Math.abs(delta) <= 8) return;
        suppressClick.current = true;
        event.currentTarget.dataset.dragging = "true";
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.scrollLeft = drag.startLeft - delta;
      }}
      onPointerLeave={event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) finishMouseDrag(event);
      }}
      onPointerUp={finishMouseDrag} onPointerCancel={finishMouseDrag} onLostPointerCapture={finishMouseDrag}
      onClickCapture={event => {
        if (suppressClick.current && event.detail > 0) {
          event.stopPropagation();
          suppressClick.current = false;
        }
      }}
      onTouchStart={event => {
        const touch = event.touches[0];
        touchStart.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { touchStart.current = null; }}
      onTouchEnd={event => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start) return;
        const touch = event.changedTouches[0];
        const distanceY = touch.clientY - start.y;
        if (distanceY > 90 && distanceY > Math.abs(touch.clientX - start.x) * 1.5) onClose();
      }}>
      {cards.map((card, index) => <button type="button" key={card.label} data-taste-card={index}
        className={styles.card} onClick={() => onCardClick(index)}>
        <small>{card.label}</small>
        <strong>{card.title}</strong>
        <span className={styles.lines}>{card.lines.map((line, lineIndex) => <span key={lineIndex}>{line}</span>)}</span>
      </button>)}
    </div>
    {cards.length > 1 && <div className={styles.railActions}>
      <button type="button" aria-label={t("이전 취향 카드")} onClick={() => pageCards(-1)}><ChevronLeft size={20} /></button>
      <button type="button" aria-label={t("다음 취향 카드")} onClick={() => pageCards(1)}><ChevronRight size={20} /></button>
    </div>}
  </>;
}
