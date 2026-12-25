"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { trackApplicationError } from "@/lib/analytics/events";
import { AppearanceSync } from "@/components/appearance/appearance-picker";
import "./globals.css";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const reportedError = useRef<Error | null>(null);
  useEffect(() => {
    if (reportedError.current === error) return;
    reportedError.current = error;
    trackApplicationError();
  }, [error]);

  return (
    <html lang="ko" suppressHydrationWarning>
      <body>
        <AppearanceSync />
        <main id="main" style={{ maxWidth: 720, margin: "80px auto", padding: 24 }}>
          <h1>잠시 정보를 불러오지 못했어요.</h1>
          <p>연결을 확인한 뒤 다시 시도해 주세요.</p>
          <button onClick={reset}>다시 시도</button>
          <p><Link href="/">무비모 홈으로</Link></p>
        </main>
      </body>
    </html>
  );
}
