import { Explore } from "@/components/home-explore";
export default async function Page({ params }: { params: Promise<{ look: string }> }) {
  const { look } = await params;
  return <Explore lookSlug={look} />;
}
