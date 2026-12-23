import { workspaceFontUrl } from "@/lib/workspace-font";
import { getImageProps } from "next/image";
import { loginPosters, loginPosterSize } from "@/components/auth/auth-posters";
import { getSupabaseSessionStorageKey } from "@/lib/supabase/config";
import type { Metadata } from "next";
import { SettingsSession } from "@/components/profile/settings-session";

export const metadata: Metadata = { title: "설정", robots: { index: false, follow: false } };

// Warm just the first poster while the guest waits for the session check.
const preloadGuestPoster = `(() => {
  const { storageKey, srcSet, sizes } = document.currentScript.dataset;
  try {
    if (!storageKey || localStorage.getItem(storageKey)) return;
  } catch {
    return;
  }
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = "image";
  link.imageSizes = sizes;
  link.imageSrcset = srcSet;
  link.fetchPriority = "high";
  document.head.append(link);
})();`;

export default function SettingsPage() {
  const storageKey = getSupabaseSessionStorageKey(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "");
  const { props } = getImageProps({ src: loginPosters[0].src, alt: "", ...loginPosterSize });
  return <>
    <link rel="preload" href={workspaceFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
    <script
      data-storage-key={storageKey}
      data-src-set={props.srcSet}
      data-sizes={props.sizes}
      dangerouslySetInnerHTML={{ __html: preloadGuestPoster }}
    />
    <SettingsSession />
  </>;
}
