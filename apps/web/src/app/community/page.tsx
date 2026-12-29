import { getServerI18n } from "@/lib/i18n-server";
import { landingFontUrl } from "@/lib/landing-font";
import { publicPageMetadata } from "@/lib/public-metadata";
import { PublicLayout } from "@/components/public/public-layout";
import { PublicCommunity } from "@/components/public/public-community";
import { readPublicSocial } from "@/server/social/public-repository";
import styles from "@/components/public/public.module.css";
export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { locale, t } = await getServerI18n();
  return publicPageMetadata({
    locale,
    title: t("공개 영화 기록과 감상평"),
    description: t("다른 사람들이 공개한 영화 별점과 감상평을 읽어보세요. 같은 영화를 다르게 본 사람들의 기록에서 다음에 볼 영화를 찾을 수 있어요."),
    path: "/community",
  });
}

export default async function Page() {
  const data = await readPublicSocial({ q: "", page: 1 });
  return (
    <PublicLayout>
      <link rel="preload" href={landingFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
      <main id="main" className={styles.page}><PublicCommunity initialData={data} /></main>
    </PublicLayout>
  );
}
