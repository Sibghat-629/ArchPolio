import { PastJobForm } from "@/components/past-job-form";

export default async function EditJobPage({ params }: PageProps<"/jobs/[id]">) {
  const { id } = await params;
  return <PastJobForm jobId={id} />;
}
