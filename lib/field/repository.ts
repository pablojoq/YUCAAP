import { catalogFromRow, type CatalogEntry } from "./sfe";
import "server-only";
import { cache } from "react";
import { farmContext } from "@/lib/tenancy";
import { addDays } from "@/lib/domain/schedule";
import { demoWorkspace } from "./demo";
import {
  phaseFor,
  type Workspace,
  type PlanActivity,
  type PlanInput,
  type Execution,
  planConfigSchema,
} from "./domain";

// Tipos de filas adaptados explícitamente desde las relaciones existentes de Supabase.
type Row = Record<string, unknown>;
const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? (value as Row[]) : [];
const text = (value: unknown, fallback = "") =>
  typeof value === "string" ? value : fallback;
const num = (value: unknown, fallback = 0) =>
  value == null ? fallback : Number(value);
function activity(row: Row): PlanActivity {
  const config = row.configuracion_campo as PlanActivity | null;
  const recipes = rows(row.actividad_base_productos)
    .filter((r) => !r.eliminado_en)
    .map((r) => ({
      productId: text(r.producto_id),
      dose: num(r.dosis),
      unit: text(r.dosis_unidad),
      basis: text(r.dosis_tipo) as PlanInput["basis"],
    }));
  const day = num(row.valor_momento);
  return {
    id: text(row.id),
    code: text(row.codigo),
    name: text(row.nombre),
    day,
    phase: config?.phase ?? phaseFor(day, text(row.etapa)),
    endDay: config?.endDay,
    before: num(row.ventana_min_dias),
    after: num(row.ventana_max_dias),
    description: config?.description ?? text(row.detalles),
    kind: text(row.tipo_momento, "dias_siembra") as PlanActivity["kind"],
    dependsOn: config?.dependsOn ?? (text(row.depende_de) || null),
    mandatory: row.obligatoria !== false,
    solutionL:
      row.volumen_aplicacion == null
        ? config?.solutionL
        : num(row.volumen_aplicacion),
    solutionUnit: text(row.volumen_aplicacion_unidad) || config?.solutionUnit,
    method: config?.method,
    inputs: config?.inputs ?? recipes,
  };
}
// 0005 retira a la aplicación la lectura de columnas de costo y precio; por eso
// estas relaciones se piden con columnas explícitas en lugar de `*`.
const PLANNED_COLUMNS = [
  "id", "organizacion_id", "lote_id", "actividad_base_id", "codigo", "nombre",
  "categoria", "etapa", "tipo_momento", "valor_momento", "fecha_objetivo_original",
  "ventana_min_dias", "ventana_max_dias", "fecha_programada", "tipo_disparador",
  "condicion_texto", "depende_de", "obligatoria", "volumen_solucion_l", "decision",
  "decision_motivo", "origen", "configuracion_campo", "eliminado_en", "creado_en",
].join(",");
const EXECUTION_PRODUCT_COLUMNS = [
  "id", "ejecucion_id", "producto_id", "producto_planificado_id", "aplicado",
  "motivo_no_aplicado", "motivo_sustitucion", "cantidad", "unidad", "eliminado_en",
].join(",");
export const loadWorkspace = cache(async (): Promise<Workspace> => {
  if (
    process.env.YUCA_DEMO_MODE === "1" ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL
  )
    return demoWorkspace();
  const { db, user, member } = await farmContext();
  const org = member.organizacion_id;
  const [plans, lots, products, members, archivedLots, archivedPlans] = await Promise.all([
    db
      .from("programas_base")
      .select(
        "id,nombre,version,familia_id,configuracion,actividades_base(*,actividad_base_productos(*))",
      )
      .eq("organizacion_id", org)
      .is("eliminado_en", null)
      .order("version", { ascending: false }),
    db
      .from("lotes")
      .select(
        `*,actividades_planificadas(${PLANNED_COLUMNS},planificada_productos(*),actividades_ejecutadas(*,ejecucion_productos(${EXECUTION_PRODUCT_COLUMNS}),correcciones_ejecucion(creado_en)))`,
      )
      .eq("organizacion_id", org)
      .is("eliminado_en", null)
      .order("creado_en"),
    db
      .from("productos")
      .select(
        "id,nombre_comercial,ingrediente_activo,categoria,unidad_base,dosis_recomendada_max,dosis_unidad,estado,eliminado_en,catalogo_id",
      )
      .eq("organizacion_id", org),
    db.rpc("lista_miembros", { org }),
    db
      .from("lotes")
      .select("id,nombre,archivado_motivo")
      .eq("organizacion_id", org)
      .not("eliminado_en", "is", null)
      .order("eliminado_en", { ascending: false }),
    db
      .from("programas_base")
      .select("familia_id,id,nombre,version,archivado_motivo")
      .eq("organizacion_id", org)
      .not("eliminado_en", "is", null)
      .order("version", { ascending: false }),
  ]);
  for (const response of [plans, lots, products, members, archivedLots, archivedPlans])
    if (response.error) {
      console.error("Carga de campo", response.error);
      throw new Error(
        response.error.code === "42703" || response.error.code === "PGRST204"
          ? "MIGRATION"
          : "CONNECTION",
      );
    }
  // 0010 · fichas SFE de los productos vinculados.
  const catalogIds = [...new Set(rows(products.data).map((p) => text(p.catalogo_id)).filter(Boolean))];
  const catalog = new Map<string, CatalogEntry>();
  if (catalogIds.length) {
    const found = await db.from("catalogo_sfe").select("*").in("id", catalogIds);
    for (const r of rows(found.data)) catalog.set(text(r.id), catalogFromRow(r));
  }
  const adaptedPlans = rows(plans.data).map((p) => ({
    id: text(p.id),
    familyId: text(p.familia_id, text(p.id)),
    name: text(p.nombre),
    version: num(p.version, 1),
    config: planConfigSchema.safeParse(p.configuracion).success
      ? planConfigSchema.parse(p.configuracion)
      : undefined,
    activities: rows(p.actividades_base)
      .filter((a) => !a.eliminado_en)
      .map(activity),
  }));
  return {
    actorId: user.id,
    organizationId: org,
    // D3: sólo el administrador planifica. La base de datos lo vuelve a validar.
    owner: member.rol === "propietario",
    planner: member.rol === "propietario" || member.rol === "tecnico",
    demo: false,
    members: rows(members.data).map((m) => ({
      id: text(m.id),
      name: text(m.nombre, "Persona de la finca"),
      role: text(m.rol),
    })),
    archivedLots: rows(archivedLots.data).map((l) => ({
      id: text(l.id),
      name: text(l.nombre),
      reason: text(l.archivado_motivo),
    })),
    // Una entrada por familia: la versión más reciente archivada.
    archivedPlans: rows(archivedPlans.data)
      .filter(
        (p, i, all) =>
          all.findIndex((q) => text(q.familia_id, text(q.id)) === text(p.familia_id, text(p.id))) === i,
      )
      .map((p) => ({
        familyId: text(p.familia_id, text(p.id)),
        name: text(p.nombre),
        version: num(p.version, 1),
        reason: text(p.archivado_motivo),
      })),
    plans: adaptedPlans,
    products: rows(products.data).map((p) => ({
      id: text(p.id),
      name: text(p.nombre_comercial),
      ingredient: text(p.ingrediente_activo),
      category: text(p.categoria),
      unit: text(p.unidad_base),
      dose:
        p.dosis_recomendada_max == null
          ? undefined
          : num(p.dosis_recomendada_max),
      doseUnit: text(p.dosis_unidad),
      active: p.estado === "activo" && !p.eliminado_en,
      catalogId: text(p.catalogo_id) || undefined,
      catalog: catalog.get(text(p.catalogo_id)),
    })),
    lots: rows(lots.data).map((l) => {
      const plan = adaptedPlans.find((p) => p.id === l.programa_id);
      const snapshot = l.plan_snapshot as {
        name?: string;
        version?: number;
      } | null;
      return {
        id: text(l.id),
        name: text(l.nombre),
        variety: text(l.variedad, "Por confirmar"),
        areaHa: num(l.area_m2) / 10000,
        plantingDate: text(l.fecha_siembra),
        plants: num(l.plantas_reales, num(l.plantas_teoricas)),
        planId: text(l.programa_id),
        planName: snapshot?.name ?? plan?.name ?? "Plan histórico",
        planVersion: snapshot?.version ?? plan?.version ?? 1,
        activities: rows(l.actividades_planificadas)
          .filter((a) => !a.eliminado_en)
          .map((a) => {
            const base = adaptedPlans
              .flatMap((p) => p.activities)
              .find((b) => b.id === a.actividad_base_id);
            const adapted = activity(a);
            const execs: Execution[] = rows(a.actividades_ejecutadas)
              .filter((e) => !e.eliminado_en)
              .sort((a, b) =>
                text(a.creado_en).localeCompare(text(b.creado_en)),
              )
              .map((e) => ({
                id: text(e.id),
                date: text(e.fecha_ejecucion),
                outcome: text(e.resultado) as Execution["outcome"],
                note: text(e.notas),
                registeredBy: text(e.registrado_por) || undefined,
                registeredAt: text(e.fecha_registro) || undefined,
                responsibleId:
                  e.responsable_id == null ? null : text(e.responsable_id),
                reportedBy: text(e.reportado_por) || undefined,
                indirect: e.registro_indirecto === true,
                durationSec:
                  e.duracion_registro_seg == null
                    ? undefined
                    : num(e.duracion_registro_seg),
                capturedAt: text(e.capturado_en) || undefined,
                correctedAt:
                  rows(e.correcciones_ejecucion)
                    .map((c) => text(c.creado_en))
                    .sort()
                    .pop() || undefined,
                inputs: rows(e.ejecucion_productos)
                  .filter((p) => !p.eliminado_en)
                  .map((p) => ({
                    productId: text(p.producto_id),
                    amount: p.cantidad == null ? undefined : num(p.cantidad),
                    unit: text(p.unidad, "cc"),
                    applied: !!p.aplicado,
                    reason: text(p.motivo_no_aplicado),
                  })),
              }));
            return {
              ...adapted,
              inputs: a.configuracion_campo
                ? adapted.inputs
                : (base?.inputs ?? []),
              description:
                adapted.description ||
                base?.description ||
                text(a.condicion_texto),
              originalDate: text(a.fecha_objetivo_original),
              date: text(a.fecha_programada),
              endDate: addDays(
                text(a.fecha_programada),
                num(a.ventana_max_dias),
              ),
              extra: a.origen !== "programa_base",
              decision: text(a.decision, "ninguna") as
                | "ninguna"
                | "no_requerida"
                | "cancelada",
              executions: execs,
            };
          }),
      };
    }),
    loadedAt: new Date().toISOString(),
  };
});
