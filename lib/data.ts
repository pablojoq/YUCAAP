import { demoActivities, demoLot, demoProducts } from "@/lib/demo-data";
import type { ExecutionDetail, PlannedActivity } from "@/lib/domain/types";
import { agriculturalToday, daysBetween } from "@/lib/domain/schedule";
import { serverSupabase } from "@/lib/supabase/server";

export type LotSummary = {
  id: string;
  code: string;
  name: string;
  areaM2: number;
  plantingDate: string;
  plants: number;
  theoreticalPlants: number;
  realPlants: number | null;
  dds: number;
  crop: string;
  variety: string | null;
  status: "planificado" | "activo" | "finalizado";
};
export type QuickProduct = {
  key: string;
  plannedProductId?: string;
  productId?: string;
  name: string;
  amount: string;
  applied: boolean;
  state?: "activo" | "descontinuado";
  actualAmount?: number;
  unit?: string;
  reason?: string;
  substitutionReason?: string;
  newProduct?: {
    name: string;
    category: string;
    ingredient?: string;
    formulation?: string;
    applicationUnit: "g" | "kg" | "ml" | "cc" | "L";
  };
};

export type QuickProductOption = { id: string; name: string; category: string; defaultUnit: string };
export type CatalogProduct = {
  id: string; name: string; category: string; ingredient: string | null; formulation: string | null;
  applicationUnit: "g" | "ml"; dose: string; recipeCount: number; price: string; state: "Activo" | "Descontinuado";
  purchaseQuantity?: number; purchaseUnit?: "g" | "kg" | "ml" | "cc" | "L" | "unidad"; purchasePrice?: number;
};

export function hasSupabase() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

type DatabaseLot = {
  id: string;
  codigo: string;
  nombre: string;
  area_m2: number | string;
  fecha_siembra: string;
  plantas_reales: number | null;
  plantas_teoricas: number | null;
  cultivo: string;
  variedad: string | null;
  estado: LotSummary["status"];
};

function mapLot(data: DatabaseLot): LotSummary {
  return {
    id: data.id,
    code: data.codigo,
    name: data.nombre,
    areaM2: Number(data.area_m2),
    plantingDate: data.fecha_siembra,
    plants: data.plantas_reales ?? data.plantas_teoricas ?? 0,
    theoreticalPlants: data.plantas_teoricas ?? 0,
    realPlants: data.plantas_reales,
    dds: daysBetween(data.fecha_siembra),
    crop: data.cultivo,
    variety: data.variedad,
    status: data.estado,
  };
}

function demoLotSummary(): LotSummary {
  return {
    ...demoLot,
    theoreticalPlants: demoLot.plants,
    realPlants: null,
    crop: "yuca",
    variety: "Valencia",
    status: "activo",
  };
}

export async function lots(): Promise<LotSummary[]> {
  if (!hasSupabase()) return [demoLotSummary()];
  const supabase = await serverSupabase();
  const { data, error } = await supabase
    .from("lotes")
    .select("id, codigo, nombre, area_m2, fecha_siembra, plantas_reales, plantas_teoricas, cultivo, variedad, estado")
    .is("eliminado_en", null)
    .order("fecha_siembra", { ascending: false });
  if (error) throw new Error(`No se pudieron cargar los lotes: ${error.message}`);
  return ((data ?? []) as DatabaseLot[]).map(mapLot);
}

export async function lotById(id: string): Promise<LotSummary | null> {
  if (!hasSupabase()) return id === demoLot.id ? demoLotSummary() : null;
  const supabase = await serverSupabase();
  const { data, error } = await supabase
    .from("lotes")
    .select("id, codigo, nombre, area_m2, fecha_siembra, plantas_reales, plantas_teoricas, cultivo, variedad, estado")
    .eq("id", id)
    .is("eliminado_en", null)
    .maybeSingle();
  if (error) throw new Error(`No se pudo cargar el lote: ${error.message}`);
  return data ? mapLot(data as DatabaseLot) : null;
}

export async function activeLot(): Promise<LotSummary> {
  const available = await lots();
  const selected = available.find((lot) => lot.status === "activo") ?? available[0];
  if (!selected) throw new Error("No hay lotes disponibles en esta organización.");
  return selected;
}

type DatabaseActivity = {
  id: string;
  codigo: string;
  nombre: string;
  categoria: string;
  etapa: string | null;
  valor_momento: number | null;
  condicion_texto: string | null;
  fecha_objetivo_original: string;
  fecha_programada: string;
  ventana_min_dias: number;
  ventana_max_dias: number;
  obligatoria: boolean;
  tipo_disparador: string;
  decision: "ninguna" | "cancelada" | "no_requerida";
  planificada_productos: {
    id: string;
    cantidad_original: number | string;
    unidad_original: string;
    productos: { nombre_comercial: string; estado: "activo" | "descontinuado" } | null;
  }[] | null;
  actividades_ejecutadas:
    | {
        id: string;
        fecha_ejecucion: string;
        resultado: "completa" | "parcial" | "no_realizada";
        fecha_registro: string;
        registro_indirecto: boolean;
        duracion_registro_seg: number;
        registro_completo: boolean;
        ejecucion_productos: {
          aplicado: boolean;
          cantidad: number | string | null;
          unidad: string | null;
          motivo_no_aplicado: string | null;
          productos: { nombre_comercial: string } | null;
        }[] | null;
      }[]
    | null;
};

export async function lotActivities(lotId: string): Promise<PlannedActivity[]> {
  if (!hasSupabase()) return demoActivities;
  const supabase = await serverSupabase();
  const { data, error } = await supabase
    .from("actividades_planificadas")
    .select(
      "id, codigo, nombre, categoria, etapa, valor_momento, condicion_texto, fecha_objetivo_original, fecha_programada, ventana_min_dias, ventana_max_dias, obligatoria, tipo_disparador, decision, planificada_productos(id, cantidad_original, unidad_original, productos(nombre_comercial, estado)), actividades_ejecutadas(id, fecha_ejecucion, resultado, fecha_registro, registro_indirecto, duracion_registro_seg, registro_completo, ejecucion_productos(aplicado, cantidad, unidad, motivo_no_aplicado, productos(nombre_comercial)))",
    )
    .eq("lote_id", lotId)
    .is("eliminado_en", null)
    .order("fecha_programada");

  if (error) throw new Error(`No se pudo cargar el programa del lote: ${error.message}`);

  return ((data ?? []) as unknown as DatabaseActivity[]).map((item) => {
    const execution = item.actividades_ejecutadas
      ?.slice()
      .sort((a, b) => b.fecha_ejecucion.localeCompare(a.fecha_ejecucion))[0];
    return {
      id: item.id,
      code: item.codigo,
      name: item.nombre,
      category: item.categoria,
      phase: item.etapa ?? undefined,
      dayOffset: item.valor_momento ?? undefined,
      detail: item.condicion_texto ?? undefined,
      originalDate: item.fecha_objetivo_original,
      scheduledDate: item.fecha_programada,
      windowMinDays: item.ventana_min_dias,
      windowMaxDays: item.ventana_max_dias,
      mandatory: item.obligatoria,
      conditional: ["condicional", "monitoreo"].includes(item.tipo_disparador),
      decision: item.decision,
      products: (item.planificada_productos ?? []).map((product) => ({
        id: product.id,
        name: product.productos?.nombre_comercial ?? "Producto sin nombre",
        state: product.productos?.estado,
        plannedAmount: Number(product.cantidad_original),
        plannedUnit: product.unidad_original,
      })),
      execution: execution
        ? {
            id: execution.id,
            date: execution.fecha_ejecucion,
            outcome: execution.resultado,
            registeredAt: execution.fecha_registro,
            direct: !execution.registro_indirecto,
            durationSeconds: execution.duracion_registro_seg,
            complete: execution.registro_completo,
            products: (execution.ejecucion_productos ?? []).map((product) => ({
              name: product.productos?.nombre_comercial ?? "Producto sin nombre",
              applied: product.aplicado,
              amount: product.cantidad == null ? undefined : Number(product.cantidad),
              unit: product.unidad ?? undefined,
              reason: product.motivo_no_aplicado ?? undefined,
            })),
          }
        : undefined,
    };
  });
}

export async function executionDetail(executionId: string, lotId: string): Promise<ExecutionDetail | null> {
  if (!hasSupabase()) {
    const activity = demoActivities[0];
    return {
      id: executionId, lotId, activity: { id: activity.id, code: activity.code, name: activity.name, mixingRelevant: false, populationRelevant: false },
      outcome: "completa", executionDate: activity.execution?.date ?? agriculturalToday().toISOString().slice(0, 10), estimatedDate: false,
      areaM2: demoLot.areaM2, workMode: "ninguno", complete: false, products: [],
    };
  }
  const supabase = await serverSupabase();
  const { data, error } = await supabase.from("actividades_ejecutadas").select(
    "id, lote_id, resultado, fecha_ejecucion, fecha_estimada, reportado_por, area_m2, plantas_tratadas, hora, volumen_solucion_l, numero_tanques, capacidad_tanque_l, trabajadores, trabajo_cantidad, trabajo_unidad, metodo, equipo, clima, motivo_desviacion, notas, registro_completo, actividades_planificadas(id, codigo, nombre, volumen_solucion_l, planificada_productos(dosis_tipo)), ejecucion_productos(id, aplicado, cantidad, unidad, motivo_no_aplicado, motivo_sustitucion, productos(nombre_comercial), planificada_productos(cantidad_original, unidad_original, dosis_tipo))",
  ).eq("id", executionId).eq("lote_id", lotId).is("eliminado_en", null).maybeSingle();
  if (error) throw new Error(`No se pudo cargar el registro: ${error.message}`);
  if (!data) return null;
  const row = data as unknown as {
    id: string; lote_id: string; resultado: ExecutionDetail["outcome"]; fecha_ejecucion: string; fecha_estimada: boolean;
    reportado_por: string | null; area_m2: number | string | null; plantas_tratadas: number | null; hora: string | null; volumen_solucion_l: number | string | null;
    numero_tanques: number | string | null; capacidad_tanque_l: number | string | null; trabajadores: number | null;
    trabajo_cantidad: number | string | null; trabajo_unidad: "hora" | "jornada" | "fijo" | null;
    metodo: string | null; equipo: string | null; clima: string | null; motivo_desviacion: string | null; notas: string | null;
    registro_completo: boolean; actividades_planificadas: { id: string; codigo: string; nombre: string; volumen_solucion_l: number | string | null; planificada_productos: { dosis_tipo: ExecutionDetail["products"][number]["basis"] }[] | null } | null;
    ejecucion_productos: { id: string; aplicado: boolean; cantidad: number | string | null; unidad: string | null;
      motivo_no_aplicado: string | null; motivo_sustitucion: string | null; productos: { nombre_comercial: string } | null;
      planificada_productos: { cantidad_original: number | string; unidad_original: string; dosis_tipo: ExecutionDetail["products"][number]["basis"] } | null }[] | null;
  };
  if (!row.actividades_planificadas) return null;
  const bases = row.actividades_planificadas.planificada_productos?.map((product) => product.dosis_tipo) ?? [];
  const { data: laborCost } = await supabase.from("costos").select("costo_unitario")
    .eq("ejecucion_id", row.id).eq("categoria", "mano_obra").eq("origen", "ejecucion").is("eliminado_en", null).limit(1).maybeSingle();
  return {
    id: row.id, lotId: row.lote_id,
    activity: {
      id: row.actividades_planificadas.id, code: row.actividades_planificadas.codigo, name: row.actividades_planificadas.nombre,
      mixingRelevant: bases.some((basis) => basis === "concentracion_mezcla" || basis === "tanque"),
      populationRelevant: bases.includes("planta"),
      plannedSolutionVolumeL: row.actividades_planificadas.volumen_solucion_l == null ? undefined : Number(row.actividades_planificadas.volumen_solucion_l),
    },
    outcome: row.resultado, executionDate: row.fecha_ejecucion, estimatedDate: row.fecha_estimada,
    responsibleName: row.reportado_por ?? undefined, areaM2: row.area_m2 == null ? undefined : Number(row.area_m2),
    plantsTreated: row.plantas_tratadas ?? undefined, hour: row.hora?.slice(0, 5),
    solutionVolumeL: row.volumen_solucion_l == null ? undefined : Number(row.volumen_solucion_l),
    tankCount: row.numero_tanques == null ? undefined : Number(row.numero_tanques),
    tankCapacityL: row.capacidad_tanque_l == null ? undefined : Number(row.capacidad_tanque_l),
    workers: row.trabajadores ?? undefined, workMode: row.trabajo_unidad ?? "ninguno",
    workQuantity: row.trabajo_cantidad == null ? undefined : Number(row.trabajo_cantidad),
    laborUnitPrice: laborCost?.costo_unitario == null ? undefined : Number(laborCost.costo_unitario),
    method: row.metodo ?? undefined, equipment: row.equipo ?? undefined, weather: row.clima ?? undefined,
    deviationReason: row.motivo_desviacion ?? undefined, note: row.notas ?? undefined, complete: row.registro_completo,
    products: (row.ejecucion_productos ?? []).map((product) => ({
      id: product.id, name: product.productos?.nombre_comercial ?? "Producto sin nombre", applied: product.aplicado,
      amount: product.cantidad == null ? undefined : Number(product.cantidad), unit: product.unidad ?? undefined,
      reason: product.motivo_no_aplicado ?? undefined, substitutionReason: product.motivo_sustitucion ?? undefined,
      plannedAmount: product.planificada_productos == null ? undefined : Number(product.planificada_productos.cantidad_original),
      plannedUnit: product.planificada_productos?.unidad_original,
      basis: product.planificada_productos?.dosis_tipo,
    })),
  };
}

export type LotProgramInfo = { id: string; name: string; version: number; activities: number };

export async function lotProgramInfo(lotId: string): Promise<LotProgramInfo | null> {
  if (!hasSupabase()) return { id: "demo-program", name: "Programa operativo de yuca", version: 1, activities: demoActivities.length };
  const supabase = await serverSupabase();
  const { data: planned, count } = await supabase
    .from("actividades_planificadas")
    .select("actividad_base_id", { count: "exact" })
    .eq("lote_id", lotId)
    .is("eliminado_en", null)
    .not("actividad_base_id", "is", null)
    .limit(1);
  const baseId = planned?.[0]?.actividad_base_id;
  if (!baseId) return null;
  const { data: base } = await supabase.from("actividades_base").select("programa_id").eq("id", baseId).maybeSingle();
  if (!base?.programa_id) return null;
  const { data: program } = await supabase.from("programas_base").select("id, nombre, version").eq("id", base.programa_id).maybeSingle();
  return program ? { id: program.id, name: program.nombre, version: program.version, activities: count ?? 0 } : null;
}

export async function plannedProducts(
  plannedActivityId: string,
): Promise<QuickProduct[]> {
  if (!hasSupabase()) {
    return [
      { key: "verango", plannedProductId: "verango", name: "Verango 50 SC", amount: "150 cc", unit: "cc", applied: true },
      { key: "manager", plannedProductId: "manager", name: "Manager 35 SC", amount: "60 cc", unit: "cc", applied: true },
      { key: "tecnophy", plannedProductId: "tecnophy", name: "Tecnophy pH", amount: "30 cc", unit: "cc", applied: true },
    ];
  }
  const supabase = await serverSupabase();
  const { data, error } = await supabase
    .from("planificada_productos")
    .select("id, producto_id, cantidad_original, unidad_original, productos(nombre_comercial, estado)")
    .eq("planificada_id", plannedActivityId)
    .is("eliminado_en", null);
  if (error) throw new Error(`No se pudieron cargar los productos planificados: ${error.message}`);
  return ((data ?? []) as unknown as {
    id: string;
    producto_id: string;
    cantidad_original: number;
    unidad_original: string;
    productos: { nombre_comercial: string; estado: "activo" | "descontinuado" } | null;
  }[]).map((item) => ({
    key: item.id,
    plannedProductId: item.id,
    productId: item.producto_id,
    name: item.productos?.nombre_comercial ?? "Producto",
    amount: `${item.cantidad_original} ${item.unidad_original}`,
    unit: item.unidad_original,
    applied: item.productos?.estado !== "descontinuado",
    state: item.productos?.estado,
  }));
}

export async function quickProductOptions(plannedActivityId: string): Promise<QuickProductOption[]> {
  if (!hasSupabase()) return demoProducts.map((product, index) => ({ id: `demo-${index}`, name: product.name, category: product.category, defaultUnit: product.dose.includes("cc") ? "cc" : "g" }));
  const supabase = await serverSupabase();
  const { data: activity, error: activityError } = await supabase.from("actividades_planificadas")
    .select("organizacion_id")
    .eq("id", plannedActivityId)
    .is("eliminado_en", null)
    .single();
  if (activityError || !activity) throw new Error("No se pudo identificar la organización de la actividad.");
  const { data, error } = await supabase.from("productos")
    .select("id, nombre_comercial, categoria, unidad_base")
    .eq("organizacion_id", activity.organizacion_id)
    .eq("estado", "activo")
    .is("eliminado_en", null)
    .order("nombre_comercial");
  if (error) throw new Error(`No se pudo cargar el catálogo: ${error.message}`);
  return (data ?? []).map((product) => ({ id: product.id, name: product.nombre_comercial, category: product.categoria, defaultUnit: product.unidad_base === "ml" ? "cc" : "g" }));
}

export async function productsForOrganization(): Promise<CatalogProduct[]> {
  if (!hasSupabase()) return demoProducts.map((product, index) => ({
    id: `demo-${index}`, name: product.name, category: product.category, ingredient: null, formulation: null,
    applicationUnit: product.dose.includes("cc") ? "ml" : "g", dose: product.dose, recipeCount: 1, price: product.price,
    purchaseQuantity: undefined, purchaseUnit: undefined, purchasePrice: undefined,
    state: product.state as "Activo" | "Descontinuado",
  }));
  const supabase = await serverSupabase();
  const { data, error } = await supabase
    .from("productos")
    .select("id, nombre_comercial, categoria, ingrediente_activo, formulacion, dimension, unidad_base, dosis_recomendada_max, dosis_unidad, precio_referencia, estado, actividad_base_productos(dosis, dosis_unidad), precios_producto(cantidad, unidad, precio_total, fecha, creado_en)")
    .is("eliminado_en", null)
    .order("nombre_comercial");
  if (error) throw new Error(`No se pudo cargar el catálogo de productos: ${error.message}`);
  return ((data ?? []) as unknown as {
    id: string; nombre_comercial: string; categoria: string; ingrediente_activo: string | null; formulacion: string | null; dimension: "masa" | "volumen"; unidad_base: "g" | "ml"; dosis_recomendada_max: number | null; dosis_unidad: string | null;
    precio_referencia: number | null; estado: string; actividad_base_productos: { dosis: number | string; dosis_unidad: string }[] | null;
    precios_producto: { cantidad: number | string; unidad: "g" | "kg" | "ml" | "cc" | "L" | "unidad"; precio_total: number | string; fecha: string; creado_en: string }[] | null;
  }[]).map((item) => {
    const latestPrice = [...(item.precios_producto ?? [])]
      .sort((left, right) => `${right.fecha}-${right.creado_en}`.localeCompare(`${left.fecha}-${left.creado_en}`))[0];
    return {
      id: item.id,
      name: item.nombre_comercial,
      category: item.categoria,
      ingredient: item.ingrediente_activo,
      formulation: item.formulacion,
      applicationUnit: item.unidad_base,
      dose: item.actividad_base_productos?.length
        ? item.actividad_base_productos.length === 1
          ? `${item.actividad_base_productos[0].dosis} ${item.actividad_base_productos[0].dosis_unidad}`
          : `${item.actividad_base_productos.length} recetas por actividad`
        : item.dosis_recomendada_max == null ? "Por confirmar" : `${item.dosis_recomendada_max} ${item.dosis_unidad ?? ""}`,
      recipeCount: item.actividad_base_productos?.length ?? 0,
      price: latestPrice
        ? `${new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 }).format(Number(latestPrice.precio_total))} / ${Number(latestPrice.cantidad).toLocaleString("es-CR")} ${latestPrice.unidad}`
        : item.precio_referencia == null ? "Por confirmar" : new Intl.NumberFormat("es-CR", { style: "currency", currency: "CRC", maximumFractionDigits: 0 }).format(item.precio_referencia),
      purchaseQuantity: latestPrice ? Number(latestPrice.cantidad) : undefined,
      purchaseUnit: latestPrice?.unidad,
      purchasePrice: latestPrice ? Number(latestPrice.precio_total) : undefined,
      state: item.estado === "activo" ? "Activo" as const : "Descontinuado" as const,
    };
  });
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
    date: string;
    note?: string;
    executionId?: string;
    activity?: string;
    quantity?: number;
    unit?: string;
    unitCost?: number;
    origin?: "manual" | "ejecucion" | "prorrateo";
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
        { id: "1", description: "Rastra · 2 pases", category: "maquinaria", amount: 23333, state: "real", date: agriculturalToday().toISOString().slice(0, 10) },
        { id: "2", description: "Subsolado", category: "maquinaria", amount: 23333, state: "real", date: agriculturalToday().toISOString().slice(0, 10) },
        { id: "3", description: "Encamado", category: "maquinaria", amount: 23334, state: "real", date: agriculturalToday().toISOString().slice(0, 10) },
      ],
    };
  }
  const supabase = await serverSupabase();
  const { data } = await supabase
    .from("costos")
    .select("id, descripcion, categoria, monto, estado, fecha_gasto, notas, ejecucion_id, cantidad, unidad, costo_unitario, origen, actividades_ejecutadas(actividades_planificadas(codigo, nombre))")
    .eq("lote_id", lot.id)
    .eq("es_grupo", false)
    .is("eliminado_en", null)
    .order("fecha_gasto", { ascending: false });
  const rows = ((data ?? []) as unknown as {
    id: string; descripcion: string; categoria: string; monto: number | string; estado: CostSummary["rows"][number]["state"];
    fecha_gasto: string; notas: string | null; ejecucion_id: string | null;
    cantidad: number | string | null; unidad: string | null; costo_unitario: number | string | null; origen: "manual" | "ejecucion" | "prorrateo";
    actividades_ejecutadas: { actividades_planificadas: { codigo: string; nombre: string } | null } | null;
  }[]).map((item) => ({
    id: item.id,
    description: item.descripcion,
    category: item.categoria,
    amount: Number(item.monto),
    state: item.estado as CostSummary["rows"][number]["state"],
    date: item.fecha_gasto,
    note: item.notas ?? undefined,
    executionId: item.ejecucion_id ?? undefined,
    activity: item.actividades_ejecutadas?.actividades_planificadas
      ? `${item.actividades_ejecutadas.actividades_planificadas.codigo} · ${item.actividades_ejecutadas.actividades_planificadas.nombre}`
      : undefined,
    quantity: item.cantidad == null ? undefined : Number(item.cantidad),
    unit: item.unidad ?? undefined,
    unitCost: item.costo_unitario == null ? undefined : Number(item.costo_unitario),
    origin: item.origen,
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

export type CostExecutionOption = { id: string; label: string };

export async function costExecutionOptions(lotId: string): Promise<CostExecutionOption[]> {
  if (!hasSupabase()) return demoActivities.flatMap((activity) => activity.execution?.id ? [{ id: activity.execution.id, label: `${activity.code} · ${activity.name}` }] : []);
  const supabase = await serverSupabase();
  const { data, error } = await supabase.from("actividades_ejecutadas")
    .select("id, fecha_ejecucion, actividades_planificadas(codigo, nombre)")
    .eq("lote_id", lotId).is("eliminado_en", null).order("fecha_ejecucion", { ascending: false });
  if (error) throw new Error(`No se pudieron cargar las ejecuciones del lote: ${error.message}`);
  return ((data ?? []) as unknown as {
    id: string; fecha_ejecucion: string; actividades_planificadas: { codigo: string; nombre: string } | null;
  }[]).map((execution) => ({
    id: execution.id,
    label: execution.actividades_planificadas
      ? `${execution.actividades_planificadas.codigo} · ${execution.actividades_planificadas.nombre} · ${execution.fecha_ejecucion}`
      : `Registro del ${execution.fecha_ejecucion}`,
  }));
}

export async function canManageCosts(lotId: string) {
  if (!hasSupabase()) return true;
  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return false;
  const { data: lot } = await supabase.from("lotes").select("organizacion_id").eq("id", lotId).is("eliminado_en", null).maybeSingle();
  if (!lot) return false;
  const { data: membership } = await supabase.from("miembros_organizacion").select("id")
    .eq("organizacion_id", lot.organizacion_id).eq("usuario_id", auth.user.id).eq("rol", "propietario")
    .eq("activo", true).is("eliminado_en", null).maybeSingle();
  return Boolean(membership);
}

export type PendingItem = {
  id: string;
  code: string;
  missing: string;
  field?: string;
  type: string;
  responsible: string;
  ageDays: number;
  priority: "baja" | "media" | "alta";
  recommendedAction?: string | null;
  originActivityId?: string | null;
  executionId?: string | null;
  costId?: string | null;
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
    .select("id, codigo, tema, dato_faltante, tipo, prioridad, creado_en, responsable_id, accion_recomendada, planificada_id, ejecucion_id, costo_id, actividades_ejecutadas(planificada_id)")
    .eq("lote_id", lotId)
    .in("estado", ["pendiente", "por_confirmar"])
    .is("eliminado_en", null)
    .order("creado_en");
  return ((data ?? []) as unknown as {
    id: string; codigo: number; tema: string; dato_faltante: string; tipo: string; prioridad: PendingItem["priority"];
    creado_en: string; responsable_id: string | null; accion_recomendada: string | null; planificada_id: string | null; ejecucion_id: string | null; costo_id: string | null;
    actividades_ejecutadas: { planificada_id: string | null } | null;
  }[]).map((item) => ({
    id: item.id,
    code: `P-${String(item.codigo).padStart(3, "0")}`,
    missing: item.tema,
    field: item.dato_faltante,
    type: item.tipo,
    responsible: item.responsable_id ? "Asignado" : "Sin asignar",
    ageDays: Math.max(0, Math.floor((Date.now() - new Date(item.creado_en).getTime()) / 86_400_000)),
    priority: item.prioridad as PendingItem["priority"],
    recommendedAction: item.accion_recomendada,
    originActivityId: item.planificada_id ?? item.actividades_ejecutadas?.planificada_id ?? null,
    executionId: item.ejecucion_id,
    costId: item.costo_id,
  }));
}
