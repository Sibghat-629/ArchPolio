import { Explore } from "@/components/home-explore";
export default async function Page({ params }: { params: Promise<{ item: string }> }) {
  const { item } = await params;
  return <Explore itemSlug={item} />;
}
