import { notFound } from "next/navigation";
import { CuratedWorkspace } from "@/components/moviemo/curated-workspace";
import { getServerI18n } from "@/lib/i18n-server";
import type { CuratedList } from "@/server/film-lists/curated";
import { findPublicList, getPublicListDetail, publicListMetadata } from "@/server/film-lists/public-lists";

export type ListPageProps = { params: Promise<{ id: string }> };

export async function listMetadata(kind: CuratedList["kind"], { params }: ListPageProps) {
  const list = findPublicList(kind, (await params).id);
  if (!list) notFound();
  const { locale } = await getServerI18n();
  return publicListMetadata(list, locale);
}

export async function CuratedListPage({ kind, params }: ListPageProps & { kind: CuratedList["kind"] }) {
  const list = findPublicList(kind, (await params).id);
  if (!list) notFound();
  return <CuratedWorkspace list={getPublicListDetail(list)} />;
}
