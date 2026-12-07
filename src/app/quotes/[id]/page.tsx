import { QuoteEditor } from "@/components/quote-editor";

export default async function QuotePage({ params }: PageProps<"/quotes/[id]">) {
  const { id } = await params;
  return <QuoteEditor quoteId={id} />;
}
