import { SharedFilmList } from "@/components/moviemo/shared-film-list";
import { getServerI18n } from "@/lib/i18n-server";
import { sharedListMetadata } from "@/lib/public-metadata";
import { getPublicListTitle } from "@/server/share-preview";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const [{ locale }, publicTitle] = await Promise.all([getServerI18n(), getPublicListTitle("lists", id)]);
  return sharedListMetadata({ locale, kind: "lists", id, publicTitle });
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <SharedFilmList id={id} />;
}
