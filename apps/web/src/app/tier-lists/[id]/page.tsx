import { SharedTierList } from "@/components/scenelog/shared-tier-list";
export const metadata = { title: "영화 티어리스트", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SharedTierList id={id} />;
}
