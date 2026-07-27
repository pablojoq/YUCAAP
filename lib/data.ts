import { demoActivities, demoLot, demoProducts } from "@/lib/demo-data";
import type { PlannedActivity } from "@/lib/domain/types";
import { serverSupabase } from "@/lib/supabase/server";

export type LotSummary = typeof demoLot;
export type QuickProduct = {
  plannedProductId: string;
  name: string;
  amount: string;
  applied: boolean;
};

export function hasSupabase() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

export async function activeLot(): Promise<LotSummary> {
  if (!hasSupabase()) return demoLot;
  const supabase = await serverSupabase();
  const { data } = await supabase
    .from("lotes")
    .select("id, codigo, nombre, area_m2, fecha_siembra, plantas_reales, plantas_teoricas")
    .eq("estado", "activo")
    .is("eliminado_en", null)
    .order("fecha_siembra", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return demoLot;
  const days =
    Math.floor(
      (Date.now() - new Date(`${data.fecha_siembra}T12:00:00Z`).getTime()) /
        86_400_000,
    ) || 0;
  return {
    id: data.id,
    code: data.codigo,
    name: data.nombre,
    areaM2: Number(data.area_m2),
    plantingDate: data.fecha_siembra,
    plants: data.plantas_reales ?? data.plantas_teoricas ?? 0,
    dds: days,
  };
}

type DatabaseActivity = {
  id: string;
  codigo: string;
  nombre: string;
  fecha_objetivo_original: string;
  fecha_programada: string;
  ventana_min_dias: number;
  ventana_max_dias: number;
  obligatoria: boolean;
  tipo_disparador: string;
  decision: "ninguna" | "cancelada" | "no_requerida";
  actividades_ejecutadas:
    | {
        fecha_ejecucion: string;
        resultado: "completa" | "parcial" | "no_realizada";
        fecha_registro: string;
        registro_indirecto: boolean;
        duracion_registro_seg: number;
        registro_completo: boolean;
      }[]
    | null;
};

export async function lotActivities(lotId: string): Promise<PlannedActivity[]> {
  if (!hasSupabase()) return demoActivities;
  const supabase = await serverSupabase();
  const { data } = await supabase
    .from("actividades_planificadas")
    .select(
      "id, codigo, nombre, fecha_objetivo_original, fecha_programada, ventana_min_dias, ventana_max_dias, obligatoria, tipo_disparador, decision, actividades_ejecutadas(fecha_ejecucion, resultado, fecha_registro, registro_indirecto, duracion_registro_seg, registro_completo)",
    )
    .eq("lote_id", lotId)
    .is("eliminado_en", null)
    .order("fecha_programada");

  return ((data ?? []) as unknown as DatabaseActivity[]).map((item) => {
    const execution = item.actividades_ejecutadas?.[0];
    return {
      id: item.id,
      code: item.codigo,
      name: item.nombre,
      originalDate: item.fecha_objetivo_original,
      scheduledDate: item.fecha_programada,
      windowMinDays: item.ventana_min_dias,
      windowMaxDays: item.ventana_max_dias,
      mandatory: item.obligatoria,
      conditional: ["condicional", "monitoreo"].includes(item.tipo_disparador),
      decision: item.decision,
      execution: execution
        ? {
            date: execution.fecha_ejecucion,
            outcome: execution.resultado,
            registeredAt: execution.fecha_registro,
            direct: !execution.registro_indirecto,
            durationSeconds: execution.duracion_registro_seg,
            complete: execution.registro_completo,
          }
        : undefined,
    };
  });
}

export async function plannedProducts(
  plannedActivityId: string,
): Promise<QuickProduct[]> {
  if (!hasSupabase()) {
    return [
      { plannedProductId: "verango", name: "Verango 50 SC", amount: "150 cc", applied: true },
      { plannedProductId: "manager", name: "Manager 35 SC", amount: "60 cc", applied: true },
      { plannedProductId: "tecnophy", name: "Tecnophy pH", amount: "30 cc", applied: true },
    ];
  }
  const supabase = await serverSupabase();
  const { data } = await supabase
    .from("planificada_productos")
    .select("id, cantidad_original, unidad_original, productos(nombre_comercial)")
    .eq("planificada_id", plannedActivityId)
    .is("eliminado_en", null);
  return ((data ?? []) as unknown as {
    id: string;
    cantidad_original: number;
    unidad_original: string;
    productos: { nombre_comercial: string } | null;
  }[]).map((item) => ({
    plannedProductId: item.id,
    name: item.productos?.nombre_comercial ?? "Producto",
    amount: `${item.cantidad_original} ${item.unidad_original}`,
    applied: true,
  }));
}

export async function productsForOrganization() {
  if (!hasSupabase()) return demoProducts;
  const supabase = await serverSupabase();
  const { data } = await supabase
    .from("productos")
    .select("nombre_comercial, categoria, dosis_recomendada_max, dosis_unidad, precio_referencia, estado")
    .is("eliminado_en", null)
    .order("nombre_comercial");
  return (data ?? []).map((item) => ({
    name: item.nombre_comercial,
    category: item.categoria,
    dose: item.dosis_recomendada_max == null ? "Por confirmar" : `${item.dosis_recomendada_max} ${item.dosis_unidad ?? ""}`,
    price: item.precio_referencia == null ? "Por confirmar" : new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 }).format(item.precio_referencia),
    state: item.estado === "activo" ? "Activo" : "Descontinuado",
  }));
}

export type CostSummary = {
  confirmed: number;
  estimated: number;
  unconfirmedCount: number;
  perPlant: number;
  rows: {
    id: string;
    description: string;
    category: string;
    amount: number;
    state: "real" | "estimado" | "por_confirmar";
  }[];
};

export async function costsForLot(lot: LotSummary): Promise<CostSummary> {
  if (!hasSupabase()) {
    return {
      confirmed: 312400,
      estimated: 28500,
      unconfirmedCount: 3,
      perPlant: 85.92,
      rows: [
        { id: "1", description: "Rastra · 2 pases", category: "Maquinaria", amount: 23333, state: "real" },
        { id: "2", description: "Subsolado", category: "Maquinaria", amount: 23333, state: "real" },
        { id: "3", description: "Encamado", category: "Maquinaria", amount: 23334, state: "real" },
      ],
    };
  }
  const supabase = await serverSupabase();
  const { data } = await supabase
    .from("costos")
    .select("id, descripcion, categoria, monto, estado")
    .eq("lote_id", lot.id)
    .eq("es_grupo", false)
    .is("eliminado_en", null)
    .order("fecha_gasto", { ascending: false });
  const rows = (data ?? []).map((item) => ({
    id: item.id,
    description: item.descripcion,
    category: item.categoria,
    amount: Number(item.monto),
    state: item.estado as CostSummary["rows"][number]["state"],
  }));
  const confirmed = rows.filter((item) => item.state === "real").reduce((sum, item) => sum + item.amount, 0);
  return {
    confirmed,
    estimated: rows.filter((item) => item.state === "estimado").reduce((sum, item) => sum + item.amount, 0),
    unconfirmedCount: rows.filter((item) => item.state === "por_confirmar").length,
    perPlant: lot.plants ? confirmed / lot.plants : 0,
    rows,
  };
}

export type PendingItem = {
  id: string;
  code: string;
  missing: string;
  type: string;
  responsible: string;
  ageDays: number;
  priority: "baja" | "media" | "alta";
};

export async function pendingForLot(lotId: string): Promise<PendingItem[]> {
  if (!hasSupabase()) {
    return [
      { id: "1", code: "P-021", missing: "Confirmar fecha de ACT-032", type: "Operativo", responsible: "Andrey", ageDays: 41, priority: "alta" },
      { id: "2", code: "P-024", missing: "Completar costo de desyerba", type: "Financiero", responsible: "Pablo", ageDays: 6, priority: "media" },
      { id: "3", code: "P-025", missing: "Motivo de producto no aplicado", type: "Fitosanitario", responsible: "Andrey", ageDays: 2, priority: "media" },
      { id: "4", code: "P-026", missing: "Confirmar variedad del lote", type: "Técnico", responsible: "Pablo", ageDays: 1, priority: "alta" },
    ];
  }
  const supabase = await serverSupabase();
  const { data } = await supabase
    .from("pendientes")
    .select("id, codigo, dato_faltante, tipo, prioridad, creado_en, responsable_id")
    .eq("lote_id", lotId)
    .in("estado", ["pendiente", "por_confirmar"])
    .is("eliminado_en", null)
    .order("creado_en");
  return (data ?? []).map((item) => ({
    id: item.id,
    code: `P-${String(item.codigo).padStart(3, "0")}`,
    missing: item.dato_faltante,
    type: item.tipo,
    responsible: item.responsable_id ? "Asignado" : "Sin asignar",
    ageDays: Math.max(0, Math.floor((Date.now() - new Date(item.creado_en).getTime()) / 86_400_000)),
    priority: item.prioridad as PendingItem["priority"],
  }));
}
