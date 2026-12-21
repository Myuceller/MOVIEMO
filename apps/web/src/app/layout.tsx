import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AnalyticsController } from "@/components/analytics/analytics-controller";
import { AppearanceSync } from "@/components/appearance/appearance-picker";
import { appearanceInitializationScript } from "@/lib/appearance";
import { siteUrl } from "@/lib/site-url";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "무비모",
  openGraph: { siteName: "무비모", locale: "ko_KR", type: "website" },
  title: { default: "무비모 Moviemo — A life in scenes.", template: "%s | 무비모" },
  description: "0.1점에 담긴 취향. 영화 기록, 포스터 달력, 친구의 추천과 나만의 영화 아카이브.",
};
export const viewport: Viewport = { colorScheme: "light dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" data-theme="system" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: appearanceInitializationScript }} /></head>
      <body>
        <a href="#main" className="skip-link">본문 바로가기</a>
        {children}
        <AppearanceSync />
        <AnalyticsController />
      </body>
    </html>
  );
}
