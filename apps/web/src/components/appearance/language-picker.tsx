"use client";

import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { localeCookieName } from "@moviemo/i18n";
import { setClientLocale, useI18n } from "@moviemo/i18n/client";
import styles from "./language-picker.module.css";

export function LanguagePicker() {
  const { locale } = useI18n();
  const router = useRouter();
  const nextLocale = locale === "ko" ? "en" : "ko";

  function changeLanguage() {
    document.cookie = `${localeCookieName}=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setClientLocale(nextLocale);
    router.refresh();
  }

  return (
    <button
      type="button"
      className={styles.picker}
      onClick={changeLanguage}
      lang={nextLocale}
      aria-label={nextLocale === "en" ? "Switch to English" : "한국어로 변경"}
    >
      <Languages size={16} aria-hidden="true" />
      {nextLocale === "en" ? "English" : "한국어"}
    </button>
  );
}
