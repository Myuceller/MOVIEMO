"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useLayoutEffect, useRef, type ComponentType, type ReactNode } from "react";
import styles from "./workspace-shell.module.css";

type Item<T extends string> = { id: T; label: string; short: string; icon: ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean | "true" | "false" }> };

/** Main menu. One pill slides to the active item, so the highlight glides instead of jumping. */
export function MainNav<T extends string>({ items, view, navigate, extra }: {
  items: readonly Item<T>[]; view: string; navigate: (view: T) => void;
  /** Extra content inside an item, such as a count badge. */ extra?: (item: Item<T>) => ReactNode;
}) {
  const { t } = useI18n();
  const nav = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const element = nav.current;
    if (!element) return;
    const active = element.querySelector<HTMLElement>("[aria-current=page]");
    if (!active) {
      element.removeAttribute("data-ready");
      return;
    }

    // The first resize notification runs after layout, before paint. A font
    // change can move the active link by resizing one of its neighbours.
    let firstMeasurement = true;
    const observer = new ResizeObserver(() => {
      // Slide between pages, but follow changes to screen width and fonts immediately.
      element.toggleAttribute("data-slide", firstMeasurement && element.hasAttribute("data-ready"));
      firstMeasurement = false;
      const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = active;
      element.style.setProperty("--pill-x", `${offsetLeft}px`);
      element.style.setProperty("--pill-y", `${offsetTop}px`);
      element.style.setProperty("--pill-w", `${offsetWidth}px`);
      element.style.setProperty("--pill-h", `${offsetHeight}px`);
      element.setAttribute("data-ready", "");
    });
    observer.observe(element);
    element.querySelectorAll("a").forEach(link => observer.observe(link));
    return () => observer.disconnect();
  }, [view]);

  return <nav data-main-nav className={styles.nav} ref={nav} aria-label={t("주 메뉴")}>
    <span className={styles.navPill} aria-hidden="true" />
    {items.map(item => <a href={`#${item.id}`} key={item.id} aria-current={view === item.id ? "page" : undefined} className={view === item.id ? styles.activeNav : ""} onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(item.id);
    }}>
      <item.icon size={22} strokeWidth={1.8} aria-hidden="true" /><span className={styles.navFull}>{t(item.label)}</span><span className={styles.navShort}>{t(item.short)}</span>{extra?.(item)}
    </a>)}
  </nav>;
}
