"use client";

import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef } from "react";
import { RecoveryHomeLogo } from "@/components/layout/home-logo-mark";
import { trackApplicationError } from "@/lib/analytics/events";
import { AppearanceSync } from "@/components/appearance/appearance-sync";
import "./globals.css";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { locale, t } = useI18n();
  const reportedError = useRef<Error | null>(null);
  useEffect(() => {
    if (reportedError.current === error) return;
    reportedError.current = error;
    trackApplicationError();
  }, [error]);

  return (
    <html lang={locale} suppressHydrationWarning>
      <body>
        <AppearanceSync />
        <main id="main" style={{ maxWidth: 720, margin: "clamp(24px, 8vh, 96px) auto", paddingInline: 24, wordBreak: "keep-all" }}>
          <RecoveryHomeLogo />
          <h1>{t("잠시 정보를 불러오지 못했어요.")}</h1>
          <p>{t("연결을 확인한 뒤 다시 시도해 주세요.")}</p>
          <button onClick={reset}>{t("다시 시도")}</button>
        </main>
      </body>
    </html>
  );
}
