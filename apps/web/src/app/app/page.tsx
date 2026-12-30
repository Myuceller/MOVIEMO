import { brandMetadata } from "@/lib/public-metadata";
import { getServerI18n } from "@/lib/i18n-server";
import { getSupabaseSessionStorageKey } from "@/lib/supabase/config";
import { MoviemoApp } from "@/components/moviemo/moviemo-app";
import styles from "@/components/moviemo/workspace-skeleton.module.css";

export async function generateMetadata() {
  const { locale, t } = await getServerI18n();
  return {
    title: t("둘러보기"),
    robots: { index: false, follow: true },
    ...brandMetadata(locale, "/app"),
  };
}

// The hint selects the initial layout and code to load. Supabase resolves the actual session.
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
    <script className={styles.entry} data-storage-key={storageKey} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: markInitialLayout }} />
    <MoviemoApp />
  </>;
}
