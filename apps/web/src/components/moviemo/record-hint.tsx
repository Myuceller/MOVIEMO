"use client";

import Image from "next/image";
import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type RefObject } from "react";
import styles from "./record-hint.module.css";

const hints = {
  start: {
    number: 1, icon: "clapper", title: "내 컬렉션에", accent: "쏙!",
    detail: <>최근에 본 영화를 기록해 볼까요?<br />‘영화 기록하기’를 눌러 주세요.</>,
  },
  search: {
    number: 2, icon: "clapper", title: "어떤 영화를", accent: "봤나요?",
    detail: <>이곳에 영화 제목을 입력하고<br />검색 결과에서 본 영화를 골라 주세요.</>,
  },
  rate: {
    number: 3, icon: "stars", title: "내 마음만큼", accent: "별점을!",
    detail: <>별을 누르거나 좌우로 드래그해 보세요.<br />0.1점씩 세밀하게 매길 수 있어요.</>,
  },
  save: {
    number: 4, icon: "ticket", title: "이제", accent: "저장을 눌러 주세요!",
  },
};

type RecordHintProps = {
  step: keyof typeof hints;
  target: RefObject<HTMLElement | null>;
  onDismiss: () => void;
  onShowResults?: () => void;
  rating?: number | null;
};

function positionHint(layer: HTMLElement, target: HTMLElement) {
  const bounds = target.getBoundingClientRect();
  const width = layer.clientWidth;
  const height = layer.clientHeight;
  const center = bounds.left + bounds.width / 2;
  const noteWidth = Math.min(440, width - 24);
  const noteCenter = Math.max(noteWidth / 2 + 12, Math.min(width - noteWidth / 2 - 12, center));
  const roomAbove = bounds.top - 76;
  const roomBelow = height - bounds.bottom - 16;
  const beside = layer.dataset.guideStep === "start" && width - bounds.right > 560;
  const space = beside ? height - 100 : Math.max(roomAbove, roomBelow);
  layer.dataset.side = beside ? "beside" : roomAbove > roomBelow ? "above" : "below";
  layer.toggleAttribute("data-compact", space < 365);
  layer.style.setProperty("--x", bounds.left + "px");
  layer.style.setProperty("--y", bounds.top + "px");
  layer.style.setProperty("--w", bounds.width + "px");
  layer.style.setProperty("--h", bounds.height + "px");
  layer.style.setProperty("--center", noteCenter + "px");
  layer.style.setProperty("--space", space + "px");
  layer.style.setProperty("--target-center", center + "px");
  layer.dataset.ready = "";
}

export default function RecordHint({ step, target, onDismiss, onShowResults, rating }: RecordHintProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const descriptionId = useId();
  const hint = hints[step];

  useLayoutEffect(() => {
    const layer = layerRef.current;
    const control = target.current;
    if (!control || !layer) return;
    if (!layer.showPopover) {
      onDismiss();
      return;
    }
    // 기존 dialog 위에 안내만 띄운다. 입력과 저장은 원래 컨트롤이 처리한다.
    const dialog = control.closest("dialog");
    const focusTarget = control.querySelector("input") ?? control;
    const previousDescription = focusTarget.getAttribute("aria-describedby");
    const previousMargin = control.style.scrollMarginTop;
    const reposition = () => positionHint(layer, control);
    const resize = new ResizeObserver(reposition);
    let cancelled = false;

    const frame = requestAnimationFrame(async () => {
      // 모바일 시트가 올라오는 중에 측정하면 별점과 강조 위치가 달라진다.
      await Promise.allSettled(dialog?.getAnimations().map(animation => animation.finished) ?? []);
      if (cancelled || !control.isConnected || (dialog && !dialog.open)) return;
      if (step === "rate" || step === "start") {
        // 위쪽에 손글씨를 읽을 공간을 남기고 실제 조작 대상까지 이동한다.
        control.style.scrollMarginTop = step === "rate" ? "26dvh" : "40dvh";
        control.scrollIntoView({ block: "center", behavior: "instant" });
      }
      layer.showPopover();
      focusTarget.setAttribute("aria-describedby", descriptionId);
      if (step !== "search") control.focus({ preventScroll: true });
      reposition();
      resize.observe(control);
      resize.observe(layer);
      document.addEventListener("scroll", reposition, true);
      document.addEventListener("focusin", handleOtherFocus);
      document.addEventListener("animationend", reposition);
    });

    const handleOtherFocus = (event: FocusEvent) => {
      // 키보드로 안내 밖의 입력란으로 이동하면 작성 흐름을 가리지 않는다.
      if (!(event.target instanceof Node) || layer.contains(event.target) || control.contains(event.target)) return;
      onDismiss();
    };

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onDismiss();
    }

    function preventBackgroundScroll(event: WheelEvent) {
      if (!event.ctrlKey) event.preventDefault();
    }

    document.addEventListener("keydown", handleEscape, true);
    document.addEventListener("wheel", preventBackgroundScroll, { passive: false });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener("scroll", reposition, true);
      document.removeEventListener("focusin", handleOtherFocus);
      control.style.scrollMarginTop = previousMargin;
      document.removeEventListener("animationend", reposition);
      document.removeEventListener("keydown", handleEscape, true);
      document.removeEventListener("wheel", preventBackgroundScroll);
      if (previousDescription) focusTarget.setAttribute("aria-describedby", previousDescription);
      else focusTarget.removeAttribute("aria-describedby");
      if (layer.matches(":popover-open")) layer.hidePopover();
      delete layer.dataset.ready;
    };
  }, [descriptionId, onDismiss, step, target]);

  return (
    <div ref={layerRef} className={styles.layer} popover="manual" data-guide-step={step}>
      <div className={styles.shade} onClick={onShowResults ?? onDismiss} aria-hidden="true" />
      <div className={styles.spotlight} aria-hidden="true" />
      <div className={styles.header}>
        <span>무비모 사용법 <strong>{hint.number} / 4</strong></span>
        <button type="button" aria-label="사용법 안내 닫기" onClick={onDismiss}>닫기 <X size={18} /></button>
      </div>
      <div className={styles.note}>
        <Image className={styles.icon} src={`/guide/${hint.icon}.png`} alt="" width={145} height={100} unoptimized />
        <div role="status" id={descriptionId}>
          <p className={styles.title}>{hint.title} <em>{hint.accent}</em></p>
          <p className={styles.detail}>
            {"detail" in hint ? hint.detail : <>
              {rating == null ? "별점은 나중에 남길 수 있어요." : `내가 고른 별점은 ${rating.toFixed(1)}점!`}<br />
              이 버튼을 누르면 내 컬렉션에 저장돼요.
            </>}
          </p>
        </div>
        {onShowResults && <button type="button" onClick={onShowResults}>목록에서 바로 고르기</button>}
      </div>
      <div className={styles.arrow} aria-hidden="true" />
    </div>
  );
}
