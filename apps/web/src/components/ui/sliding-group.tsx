"use client";

import { useLayoutEffect, useRef, type KeyboardEventHandler, type ReactNode, type Ref } from "react";
import styles from "./sliding-group.module.css";

interface SlidingGroupProps {
  ref?: Ref<HTMLDivElement>;
  as?: "div" | "nav";
  label: string;
  value: string | null;
  className?: string;
  children: ReactNode;
  onTabKeyDown?: KeyboardEventHandler<HTMLElement>;
}

// 글꼴이나 개수 변화로 이웃 버튼의 폭도 바뀐다. 선택을 바꿀 때만 이동을 애니메이션으로 보여준다.
export function SlidingPill({ value, className }: { value: string | null; className?: string }) {
  const pillRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const group = pillRef.current?.parentElement;
    if (!group) return;
    const active = group.querySelector<HTMLElement>(
      ":scope > :is([aria-current=page], [aria-pressed=true], [aria-selected=true])",
    );
    if (!active) {
      group.removeAttribute("data-ready");
      return;
    }
    let firstMeasurement = true;
    const observer = new ResizeObserver(() => {
      group.toggleAttribute("data-slide", firstMeasurement && group.hasAttribute("data-ready"));
      firstMeasurement = false;
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = active;
      group.style.setProperty("--pill-x", offsetLeft + "px");
      group.style.setProperty("--pill-y", offsetTop + "px");
      group.style.setProperty("--pill-w", offsetWidth + "px");
      group.style.setProperty("--pill-h", offsetHeight + "px");
      group.toggleAttribute("data-ready", offsetWidth > 0);
    });
    observer.observe(group);
    group.querySelectorAll(":scope > :is(a, button)").forEach(item => observer.observe(item));
    return () => observer.disconnect();
  }, [value]);

  return <span ref={pillRef} aria-hidden="true" className={className ?? styles.pill} />;
}

export function SlidingGroup({
  ref, as: Container = "div", label, value, className, children, onTabKeyDown,
}: SlidingGroupProps) {
  const defaultRole = Container === "div" ? "group" : undefined;
  return (
    <Container
      ref={ref}
      className={[styles.group, className].filter(Boolean).join(" ")}
      aria-label={label}
      data-sliding-group=""
      role={onTabKeyDown ? "tablist" : defaultRole}
      onKeyDown={onTabKeyDown}
    >
      <SlidingPill value={value} />
      {children}
    </Container>
  );
}
