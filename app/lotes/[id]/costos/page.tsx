import { notFound } from "next/navigation";
import { CostLedger } from "@/components/cost-ledger";
import { canManageCosts, costExecutionOptions, costsForLot, lotById } from "@/lib/data";
import { agriculturalToday } from "@/lib/domain/schedule";

export const metadata = { title: "Costos del lote" };
export default async function LotCostsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ editar?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const lot = await lotById(id);
  if (!lot) notFound();
  if (!await canManageCosts(id)) return <div className="card empty-state"><h2>Información financiera restringida</h2><p>Solo el propietario de la organización puede consultar o modificar los costos del lote.</p></div>;
  const [costs, executions] = await Promise.all([costsForLot(lot), costExecutionOptions(id)]);
  return <CostLedger lotId={id} costs={costs} executions={executions} today={agriculturalToday().toISOString().slice(0, 10)} initialEditId={query.editar} />;
}
