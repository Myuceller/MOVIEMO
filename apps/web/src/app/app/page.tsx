import { workspaceFontUrl } from "@/lib/workspace-font";
import { getSupabaseSessionStorageKey } from "@/lib/supabase/config";
import { MoviemoApp } from "@/components/moviemo/moviemo-app";
import styles from "@/components/moviemo/workspace-skeleton.module.css";

export const metadata = { title: "둘러보기", robots: { index: false, follow: true } };

// This hint only affects the first paint. Supabase resolves the actual session.
const markInitialLayout = `(() => {
  const entry = document.currentScript.dataset;
  if (location.hash && location.hash !== "#discover") entry.otherTab = "";
  if (location.hash === "#themes") entry.themes = "";
  try {
    const stored = entry.storageKey && localStorage.getItem(entry.storageKey);
    const session = stored && JSON.parse(stored);
    if (session?.access_token && session.refresh_token && session.expires_at) entry.savedSession = "";
  } catch {
    // Unavailable storage or invalid JSON leaves the guest layout in place.
  }
})();`;

export default function AppPage() {
  const storageKey = getSupabaseSessionStorageKey(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "");
  return <>
    <link rel="preload" href={workspaceFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
    <script className={styles.entry} data-storage-key={storageKey} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: markInitialLayout }} />
    <MoviemoApp />
  </>;
}
