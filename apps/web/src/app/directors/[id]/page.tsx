import { CuratedListPage, listMetadata, type ListPageProps } from "@/app/_curated/list-page";

export function generateMetadata(props: ListPageProps) {
  return listMetadata("director", props);
}

export default function DirectorPage({ params }: ListPageProps) {
  return <CuratedListPage kind="director" params={params} />;
}
