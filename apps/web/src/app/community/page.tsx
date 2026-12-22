import { landingFontUrl } from "@/lib/landing-font";
import { PublicLayout } from "@/components/public/public-layout";
import { PublicCommunity } from "@/components/public/public-community";
import { readPublicSocial } from "@/server/social/public-repository";
import styles from "@/components/public/public.module.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "공개 영화 기록", description: "다른 사람의 공개된 영화 별점과 감상을 읽고 다음 영화를 찾아보세요.", alternates: { canonical: "/community" } };
export default async function Page() {
  const data = await readPublicSocial({ q: "", page: 1 });
  return (
    <PublicLayout>
      <link rel="preload" href={landingFontUrl} as="font" type="font/woff2" crossOrigin="anonymous" />
      <main id="main" className={styles.page}><PublicCommunity initialData={data} /></main>
    </PublicLayout>
  );
}
