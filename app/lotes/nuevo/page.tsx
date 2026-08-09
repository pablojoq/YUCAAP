import Link from "next/link";
import { NewLotForm } from "@/components/new-lot-form";

export const metadata = { title: "Nuevo lote" };

export default function NewLotPage() {
  return <div className="content">
    <div className="page-head"><div><span className="eyebrow">Planificación desde la siembra</span><h1>Crear lote</h1><p className="subtitle">Los datos físicos determinan población, dosis y las fechas del programa propio del lote.</p></div><Link className="button ghost" href="/lotes">← Volver a lotes</Link></div>
    <NewLotForm />
  </div>;
}
