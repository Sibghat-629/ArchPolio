import { OptionSheetForm } from "@/components/option-sheet-form";
export default async function EditSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OptionSheetForm sheetId={id} />;
}
