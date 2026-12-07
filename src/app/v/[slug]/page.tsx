import { VariantDetail } from "@/components/home-explore";
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <VariantDetail slug={slug} />;
}
