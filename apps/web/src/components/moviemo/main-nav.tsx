"use client";

import { useI18n } from "@moviemo/i18n/client";
import type { ComponentType, ReactNode } from "react";
import { SlidingPill } from "@/components/ui/sliding-group";
import styles from "./workspace-shell.module.css";

type Item<T extends string> = { id: T; label: string; short: string; icon: ComponentType<{ size?: number; strokeWidth?: number; "aria-hidden"?: boolean | "true" | "false" }> };

/** Main menu. One pill slides to the active item, so the highlight glides instead of jumping. */
export function MainNav<T extends string>({ items, view, navigate, extra }: {
  items: readonly Item<T>[]; view: string; navigate: (view: T) => void;
  /** Extra content inside an item, such as a count badge. */ extra?: (item: Item<T>) => ReactNode;
}) {
  const { t } = useI18n();
  return <nav data-main-nav className={styles.nav} aria-label={t("주 메뉴")}>
    <SlidingPill value={view} className={styles.navPill} />
    {items.map(item => <a href={`#${item.id}`} key={item.id} aria-current={view === item.id ? "page" : undefined} className={view === item.id ? styles.activeNav : ""} onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(item.id);
    }}>
      <item.icon size={22} strokeWidth={1.8} aria-hidden="true" /><span className={styles.navFull}>{t(item.label)}</span><span className={styles.navShort}>{t(item.short)}</span>{extra?.(item)}
    </a>)}
  </nav>;
}
