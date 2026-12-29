"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import styles from "./scroll-to-top-button.module.css";

/** How far down the page has to be scrolled before the button shows up. */
const SHOW_AFTER_SCROLL_PX = 600;

/** A round button in the bottom right corner that brings a long page back to its top. */
export function ScrollToTopButton() {
  const { t } = useI18n();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    function updateVisibility() {
      setIsVisible(window.scrollY > SHOW_AFTER_SCROLL_PX);
    }
    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });
    return () => window.removeEventListener("scroll", updateVisibility);
  }, []);

  function scrollToTop() {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }

  return <button
    type="button"
    className={styles.button}
    data-visible={isVisible}
    aria-label={t("맨 위로")}
    tabIndex={isVisible ? 0 : -1}
    aria-hidden={!isVisible}
    onClick={scrollToTop}
  >
    <ArrowUp size={22} aria-hidden="true" />
  </button>;
}
