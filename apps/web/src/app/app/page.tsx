import { workspaceFontUrl } from "@/lib/workspace-font";
import { MoviemoApp } from "@/components/moviemo/moviemo-app";
import styles from "@/components/moviemo/workspace-skeleton.module.css";

export const metadata = { title: "둘러보기", robots: { index: false, follow: true } };

// The fragment is only available in the browser. Mark this route before the first
// layout so only discovery paints the container-selected poster during hydration.
const markOtherTab = 'if (location.hash && location.hash !== "#discover") document.currentScript.dataset.otherTab = ""';

export default function AppPage() {
  return <>
    <link rel="preload" href={workspaceFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
    <script className={styles.entry} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: markOtherTab }} />
    <MoviemoApp />
  </>;
}
