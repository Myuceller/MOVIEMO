import { workspaceFontUrl } from "@/lib/workspace-font";
import type { Metadata } from "next";
import { SettingsSession } from "@/components/profile/settings-session";

export const metadata: Metadata = { title: "설정", robots: { index: false, follow: false } };

export default function SettingsPage() {
  return <>
    <link rel="preload" href={workspaceFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
    <SettingsSession />
  </>;
}
