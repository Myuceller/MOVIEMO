import { workspaceFontUrl } from "@/lib/workspace-font";
import { getSupabaseSessionStorageKey } from "@/lib/supabase/config";
import { MoviemoApp } from "@/components/moviemo/moviemo-app";
import styles from "@/components/moviemo/workspace-skeleton.module.css";

export const metadata = { title: "둘러보기", robots: { index: false, follow: true } };

// Only size the placeholder here. Supabase still resolves the session before we show account data.
const markInitialLayout = `(() => {
  const entry = document.currentScript.dataset;
  if (location.hash && location.hash !== "#discover") entry.otherTab = "";
  try {
    if (entry.storageKey && localStorage.getItem(entry.storageKey)) entry.savedSession = "";
  } catch {
    // Storage may be unavailable in a private browsing context.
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
