import { SharedPlan } from "@/components/home-saved-plans";
export default async function Page({ params }: { params: Promise<{ share_id: string }> }) {
  const { share_id } = await params;
  return <SharedPlan shareId={share_id} />;
}
