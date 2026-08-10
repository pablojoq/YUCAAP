import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  fs
    .readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const separator = line.indexOf("=");
      return [line.slice(0, separator), line.slice(separator + 1)];
    }),
);

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const tables = [
  "organizaciones",
  "miembros_organizacion",
  "productos",
  "precios_producto",
  "programas_base",
  "actividades_base",
  "actividad_base_productos",
  "lotes",
  "actividades_planificadas",
  "planificada_productos",
  "reprogramaciones",
  "actividades_ejecutadas",
  "ejecucion_productos",
  "costos",
  "pendientes",
  "archivos",
  "cosechas",
  "historial_cambios",
];

const results = {};
for (const table of tables) {
  const { count, error } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true });
  if (!error) {
    results[table] = { ok: true, count };
    continue;
  }
  const response = await fetch(`${url}/rest/v1/${table}?select=*&limit=0`, {
    headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
  });
  const body = await response.json().catch(() => ({}));
  results[table] = {
    ok: false,
    status: response.status,
    code: body.code ?? null,
    message: body.message ?? "Error desconocido",
  };
}

const { data: memberships } = await supabase
  .from("miembros_organizacion")
  .select("organizacion_id, rol, activo");
const { data: lots } = await supabase
  .from("lotes")
  .select("organizacion_id, codigo");
const memberOrganizations = new Set(
  (memberships ?? []).filter((row) => row.activo).map((row) => row.organizacion_id),
);
const visibleSeedLots = (lots ?? []).filter((lot) =>
  memberOrganizations.has(lot.organizacion_id),
);

const { data: buckets, error: bucketError } =
  await supabase.storage.listBuckets();

const { data: relationSample, error: relationError } = await supabase
  .from("actividades_planificadas")
  .select("id, planificada_productos(id, productos(nombre_comercial)), actividades_ejecutadas(id, ejecucion_productos(id, productos(nombre_comercial)))")
  .limit(1);
const { data: plannedProductRows, error: plannedProductError } = await supabase
  .from("planificada_productos")
  .select("cantidad_original, unidad_original, productos(nombre_comercial), actividades_planificadas(codigo, lote_id, lotes(codigo))");
const { data: pendingSample, error: pendingRelationError } = await supabase
  .from("pendientes")
  .select("id, actividades_ejecutadas(planificada_id)")
  .limit(1);
const { error: fieldCaptureError } = await supabase
  .from("actividades_ejecutadas")
  .select("id, plantas_tratadas, numero_tanques, capacidad_tanque_l, trabajadores, trabajo_cantidad, trabajo_unidad")
  .limit(1);
const { error: derivedCostError } = await supabase
  .from("costos")
  .select("id, cantidad, unidad, costo_unitario, personas, origen, producto_id, ejecucion_producto_id")
  .limit(1);

console.log(
  JSON.stringify(
    {
      tables: results,
      organizationAlignment: {
        activeMemberships: memberships?.filter((row) => row.activo).length ?? 0,
        lots: lots?.length ?? 0,
        lotsInMemberOrganizations: visibleSeedLots.length,
        aligned: visibleSeedLots.length > 0,
      },
      storage: {
        ok: !bucketError,
        evidenceBucket:
          buckets?.some((bucket) => bucket.id === "evidencias") ?? false,
      },
      activityRelations: {
        ok: !relationError,
        message: relationError?.message ?? null,
        plannedProductsInSample: relationSample?.[0]?.planificada_productos?.length ?? 0,
        executionProductsInSample: relationSample?.[0]?.actividades_ejecutadas?.[0]?.ejecucion_productos?.length ?? 0,
      },
      plannedProductRelations: {
        ok: !plannedProductError,
        message: plannedProductError?.message ?? null,
        byLot: Object.fromEntries(
          Object.entries(Object.groupBy(plannedProductRows ?? [], (row) => row.actividades_planificadas?.lotes?.codigo ?? "sin_lote"))
            .map(([lot, rows]) => [lot, rows?.length ?? 0]),
        ),
        criticalSamples: (plannedProductRows ?? [])
          .filter((row) => ["Estacas Valencia", "Verango 50 SC", "Tigsafos 5E"].includes(row.productos?.nombre_comercial ?? ""))
          .map((row) => ({
            lot: row.actividades_planificadas?.lotes?.codigo,
            activity: row.actividades_planificadas?.codigo,
            product: row.productos?.nombre_comercial,
            amount: row.cantidad_original,
            unit: row.unidad_original,
          })),
      },
      pendingOriginRelation: {
        ok: !pendingRelationError,
        message: pendingRelationError?.message ?? null,
        sampleFound: Boolean(pendingSample?.[0]),
      },
      simpleFieldCapture: {
        ok: !fieldCaptureError && !derivedCostError,
        executionFields: fieldCaptureError?.message ?? "ok",
        costFields: derivedCostError?.message ?? "ok",
      },
    },
    null,
    2,
  ),
);
