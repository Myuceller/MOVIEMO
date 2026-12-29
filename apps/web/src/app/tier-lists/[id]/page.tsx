import { SharedTierList } from "@/components/moviemo/shared-tier-list";
import { getServerI18n } from "@/lib/i18n-server";
import { sharedListMetadata } from "@/lib/public-metadata";
import { getPublicListTitle } from "@/server/share-preview";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const [{ locale }, publicTitle] = await Promise.all([getServerI18n(), getPublicListTitle("tier-lists", id)]);
  return sharedListMetadata({ locale, kind: "tier-lists", id, publicTitle });
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <SharedTierList id={id} />;
}
