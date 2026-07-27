import { QuickExecutionForm } from "@/components/quick-execution-form";
import { demoActivities } from "@/lib/demo-data";

export const metadata = { title: "Registro rápido" };

export default async function QuickExecutionPage({
  searchParams,
}: {
  searchParams: Promise<{ actividad?: string }>;
}) {
  const query = await searchParams;
  const selected = demoActivities.find((item) => item.id === query.actividad) ?? demoActivities[0];
  return <div className="content"><QuickExecutionForm activityId={selected.id} activityName={selected.name} /></div>;
}
