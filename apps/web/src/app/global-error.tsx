"use client";

import { isLocaleReady } from "@moviemo/i18n";
import { useI18n } from "@moviemo/i18n/client";
import { useEffect, useRef } from "react";
import { RecoveryHomeLogo } from "@/components/layout/home-logo-mark";
import { trackApplicationError } from "@/lib/analytics/events";
import { AppearanceSync } from "@/components/appearance/appearance-sync";
import "./globals.css";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { locale, t } = useI18n();
  // 영어 사전 로드가 실패하면 React가 실패한 모듈을 재사용하므로 새로 요청한다.
  const needsEnglishMessages = !isLocaleReady(locale);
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
          <h1>{needsEnglishMessages ? "We couldn’t load the English translations." : t("잠시 정보를 불러오지 못했어요.")}</h1>
          <p>{needsEnglishMessages ? "Check your connection and try again." : t("연결을 확인한 뒤 다시 시도해 주세요.")}</p>
          <button onClick={needsEnglishMessages ? () => window.location.reload() : reset}>
            {needsEnglishMessages ? "Try again" : t("다시 시도")}
          </button>
        </main>
      </body>
    </html>
  );
}
