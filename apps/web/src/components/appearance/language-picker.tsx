"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { localeCookieName } from "@moviemo/i18n";
import { setClientLocale, useI18n } from "@moviemo/i18n/client";
import styles from "./language-picker.module.css";

export function LanguagePicker() {
  const { locale, t } = useI18n();
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  const router = useRouter();
  const nextLocale = locale === "ko" ? "en" : "ko";

  async function changeLanguage() {
    if (nextLocale === "en") {
      setStatus("loading");
      try {
        await import("@moviemo/i18n/english");
      } catch {
        setStatus("failed");
        return;
      }
      setStatus("idle");
    }
    document.cookie = `${localeCookieName}=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setClientLocale(nextLocale);
    router.refresh();
  }

  return (
    <button
      type="button"
      className={styles.picker}
      onClick={changeLanguage}
      disabled={status === "loading"}
      aria-busy={status === "loading"}
      lang={nextLocale}
      aria-label={nextLocale === "en" ? "Switch to English" : "한국어로 변경"}
    >
      <Languages size={16} aria-hidden="true" />
      {nextLocale === "en" ? "English" : "한국어"}
      {status === "failed" && <span role="alert" lang="ko">{t("다시 시도")}</span>}
    </button>
  );
}
