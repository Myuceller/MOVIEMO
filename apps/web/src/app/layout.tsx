import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AnalyticsController } from "@/components/analytics/analytics-controller";
import { AppearanceSync } from "@/components/appearance/appearance-sync";
import { appearanceInitializationScript } from "@/lib/appearance";
import { homeDescription, homeTitle } from "@/lib/public-metadata";
import { siteUrl } from "@/lib/site-url";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: "무비모",
  openGraph: { siteName: "무비모", locale: "ko_KR", type: "website" },
  title: { default: homeTitle, template: "%s | 무비모" },
  description: homeDescription,
};
export const viewport: Viewport = { colorScheme: "light dark" };

// Run before the theme script waits for CSS. Only the browser knows the entry tab.
// At 520px tall the stage always uses the portrait up to 520 × 21/20 = 546px.
// Leave larger viewports to the container query in glass-figure.module.css.
const preloadDiscoveryPortrait = `
  if (location.pathname === "/app" && (!location.hash || location.hash === "#discover")
      && matchMedia("(max-width: 546px)").matches) {
    const portrait = document.createElement("link");
    portrait.rel = "preload";
    portrait.as = "image";
    portrait.href = "/glass-figure/resting-portrait.webp";
    portrait.fetchPriority = "high";
    document.head.append(portrait);
  }
`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" data-theme="system" suppressHydrationWarning>
      <head>
        <script type="module" async dangerouslySetInnerHTML={{ __html: preloadDiscoveryPortrait }} />
        <script dangerouslySetInnerHTML={{ __html: appearanceInitializationScript }} />
      </head>
      <body>
        <a href="#main" className="skip-link">본문 바로가기</a>
        {children}
        <AppearanceSync />
        <AnalyticsController />
      </body>
    </html>
  );
}
