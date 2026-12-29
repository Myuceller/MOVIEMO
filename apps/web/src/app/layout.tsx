import { RegionSettings } from "@/components/appearance/region-picker";
import { LocaleProvider } from "@moviemo/i18n/client";
import { getServerI18n } from "@/lib/i18n-server";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AnalyticsController } from "@/components/analytics/analytics-controller";
import { AppearanceSync } from "@/components/appearance/appearance-sync";
import { appearanceInitializationScript } from "@/lib/appearance";
import { homeDescription, homeTitle } from "@/lib/public-metadata";
import { siteUrl } from "@/lib/site-url";

export async function generateMetadata(): Promise<Metadata> {
  const { locale, t } = await getServerI18n();
  const siteName = t("무비모");
  return {
    metadataBase: new URL(siteUrl),
    applicationName: siteName,
    openGraph: { siteName, locale: locale === "en" ? "en_US" : "ko_KR", type: "website" },
    title: { default: t(homeTitle), template: `%s | ${siteName}` },
    description: t(homeDescription),
  };
}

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

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { locale, region, detectedRegion, regionPreference, t } = await getServerI18n();
  return (
    <html lang={locale} data-region={region} data-theme="system" suppressHydrationWarning>
      <head>
        <script type="module" async dangerouslySetInnerHTML={{ __html: preloadDiscoveryPortrait }} />
        <script dangerouslySetInnerHTML={{ __html: appearanceInitializationScript }} />
      </head>
      <body>
        <LocaleProvider locale={locale} region={region}>
          <RegionSettings initialPreference={regionPreference} detectedRegion={detectedRegion}>
            <a href="#main" className="skip-link">{t("본문 바로가기")}</a>
            {children}
            <AppearanceSync />
            <AnalyticsController />
          </RegionSettings>
        </LocaleProvider>
      </body>
    </html>
  );
}
