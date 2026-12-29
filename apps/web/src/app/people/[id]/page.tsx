import { cache } from "react";
import { notFound } from "next/navigation";
import { BackIcon } from "@/components/ui/back-icon";
import { BackLink } from "@/components/layout/back-link";
import { PublicLayout } from "@/components/public/public-layout";
import { PublicCommunity } from "@/components/public/public-community";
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
  const { id } = await params;
  const { profiles } = await read(id);
  const { displayName } = profiles[0];
  return publicPageMetadata({
    title: `${displayName}의 공개 영화 기록`,
    description: `${displayName}님이 공개한 영화 별점과 감상평을 모아보세요. 함께 본 작품의 감상을 비교하고 새로운 영화를 찾아보세요.`,
    path: `/people/${encodeURIComponent(id)}`,
  });
}
export default async function Page({ params }: Props) {
  const { id } = await params; const data = await read(id);
  return (
    <PublicLayout>
      <main id="main" className={styles.page}>
        <BackLink href="/community" className={styles.backLink}>
          <BackIcon />공개 기록으로
        </BackLink>
        <PublicCommunity profileId={id} initialData={data} />
      </main>
    </PublicLayout>
  );
}
