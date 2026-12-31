import { getServerI18n } from "@/lib/i18n-server";
import { cache } from "react";
import { notFound } from "next/navigation";
import { BackIcon } from "@/components/ui/back-icon";
import { BackLink } from "@/components/layout/back-link";
import { PublicLayout } from "@/components/public/public-layout";
import { PublicProfileRecords } from "@/components/public/public-profile-records";
import { publicPageMetadata } from "@/lib/public-metadata";
import { readPublicSocial } from "@/server/social/public-repository";
import { ApiError } from "@/server/http/errors";
import styles from "@/components/public/public.module.css";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
const read = cache(async (id: string) => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) notFound();
  try { return await readPublicSocial({ profile: id, q: "", page: 1 }); }
  catch (error) { if (error instanceof ApiError && error.status === 404) notFound(); throw error; }
});
export async function generateMetadata({ params }: Props) {
  const { locale, t } = await getServerI18n();
  const { id } = await params;
  const { profiles } = await read(id);
  const { displayName } = profiles[0];
  return publicPageMetadata({
    locale,
    title: t("{displayName}의 공개 영화 기록", { displayName }),
    description: t("{displayName}님이 공개한 영화 별점과 감상평을 모아보세요. 함께 본 작품의 감상을 비교하고 새로운 영화를 찾아보세요.", { displayName }),
    path: `/people/${encodeURIComponent(id)}`,
  });
}
export default async function Page({ params }: Props) {
  const { t } = await getServerI18n();
  const { id } = await params; const data = await read(id);
  return (
    <PublicLayout>
      <main id="main" className={styles.page}>
        <BackLink href="/app" className={styles.backLink}>
          <BackIcon />{t("돌아가기")}
        </BackLink>
        <PublicProfileRecords profileId={id} initialData={data} />
      </main>
    </PublicLayout>
  );
}
