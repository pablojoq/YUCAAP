import { QuickExecutionForm } from "@/components/quick-execution-form";
import { lotActivities, lotById, plannedProducts, quickProductOptions } from "@/lib/data";

export const metadata = { title: "Registro rápido" };

export default async function QuickExecutionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ actividad?: string; returnTo?: string }>;
}) {
  const route = await params;
  const query = await searchParams;
  const [activities, lot] = await Promise.all([lotActivities(route.id), lotById(route.id)]);
  const selected = activities.find((item) => item.id === query.actividad) ?? activities[0];
  if (!selected) return <div className="notice">No hay actividades disponibles para registrar.</div>;
  const [products, productOptions] = await Promise.all([plannedProducts(selected.id), quickProductOptions(selected.id)]);
  const requestedReturn = query.returnTo;
  const returnTo = requestedReturn?.startsWith("/") && !requestedReturn.startsWith("//") ? requestedReturn : `/lotes/${route.id}`;
  return <QuickExecutionForm activityId={selected.id} activityName={selected.name} initialProducts={products} productOptions={productOptions} lotLabel={lot?.code ?? "Lote"} returnTo={returnTo} lotId={route.id} activityOptions={activities.map((activity) => ({ id: activity.id, code: activity.code, name: activity.name }))} />;
}
