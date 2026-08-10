import { notFound } from "next/navigation";
import { ExecutionDetailForm } from "@/components/execution-detail-form";
import { canManageCosts, executionDetail, lotById } from "@/lib/data";

export const metadata = { title: "Detalle de ejecución" };

export default async function ExecutionDetailPage({ params }: { params: Promise<{ id: string; executionId: string }> }) {
  const { id, executionId } = await params;
  const [detail, lot, canSeeFinancials] = await Promise.all([executionDetail(executionId, id), lotById(id), canManageCosts(id)]);
  if (!detail || !lot) notFound();
  return <ExecutionDetailForm detail={detail} lotAreaM2={lot.areaM2} lotPlants={lot.plants} canSeeFinancials={canSeeFinancials} />;
}
