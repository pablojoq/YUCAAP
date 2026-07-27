import { QuickExecutionForm } from "@/components/quick-execution-form";
import { lotActivities, plannedProducts } from "@/lib/data";

export const metadata = { title: "Registro rápido" };

export default async function QuickExecutionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ actividad?: string }>;
}) {
  const route = await params;
  const query = await searchParams;
  const activities = await lotActivities(route.id);
  const selected = activities.find((item) => item.id === query.actividad) ?? activities[0];
  if (!selected) return <div className="content"><div className="notice">No hay actividades disponibles para registrar.</div></div>;
  const products = await plannedProducts(selected.id);
  return <div className="content"><QuickExecutionForm activityId={selected.id} activityName={selected.name} initialProducts={products} /></div>;
}
