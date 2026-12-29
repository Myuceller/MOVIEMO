import { getServerI18n } from "@/lib/i18n-server";
import { SharedTierList } from "@/components/moviemo/shared-tier-list";
export async function generateMetadata() {
  const { t } = await getServerI18n();
  return { title: t("영화 티어리스트"), robots: { index: false, follow: false } };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SharedTierList id={id} />;
}
