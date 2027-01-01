import { CuratedListPage, listMetadata, type ListPageProps } from "@/app/_curated/list-page";

export function generateMetadata(props: ListPageProps) {
  return listMetadata("award", props);
}

export default function AwardPage({ params }: ListPageProps) {
  return <CuratedListPage kind="award" params={params} />;
}
