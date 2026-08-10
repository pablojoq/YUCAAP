import { NextResponse } from "next/server";
import { executionDetailsSchema } from "@/lib/domain/schemas";
import { serverSupabase } from "@/lib/supabase/server";

function optionalText(value?: string) {
  return value?.trim() || null;
}

function normalizedAmount(amount?: number, unit?: string) {
  if (amount == null || !unit) return null;
  if (unit === "kg" || unit === "L") return amount * 1000;
  if (["g", "ml", "cc"].includes(unit)) return amount;
  return null;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const input = executionDetailsSchema.safeParse(await request.json());
  if (!input.success) {
    return NextResponse.json({ error: input.error.issues[0]?.message ?? "Detalle inválido." }, { status: 400 });
  }
  if (input.data.outcome === "no_realizada" && input.data.products.some((product) => product.applied)) {
    return NextResponse.json({ error: "Una actividad no realizada no puede contener productos aplicados." }, { status: 400 });
  }
  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const { data: execution } = await supabase.from("actividades_ejecutadas")
    .select("id, organizacion_id, lote_id, planificada_id, responsable_id, actividades_planificadas(nombre)")
    .eq("id", id).is("eliminado_en", null).maybeSingle();
  if (!execution) return NextResponse.json({ error: "Registro no disponible." }, { status: 404 });
  const { data: membership } = await supabase.from("miembros_organizacion").select("id")
    .eq("organizacion_id", execution.organizacion_id).eq("usuario_id", auth.user.id).eq("activo", true).is("eliminado_en", null).maybeSingle();
  if (!membership) return NextResponse.json({ error: "No perteneces a la organización del lote." }, { status: 403 });
  const userId = auth.user.id;
  const organizationId = execution.organizacion_id;
  const executionId = execution.id;

  const { data: lot } = await supabase.from("lotes").select("area_m2")
    .eq("id", execution.lote_id).eq("organizacion_id", execution.organizacion_id).is("eliminado_en", null).maybeSingle();
  if (!lot) return NextResponse.json({ error: "Lote no disponible." }, { status: 404 });
  if (input.data.areaM2 != null && input.data.areaM2 > Number(lot.area_m2)) {
    return NextResponse.json({ error: `El área trabajada no puede superar ${Number(lot.area_m2).toLocaleString("es-CR")} m².` }, { status: 400 });
  }

  const { data: storedProducts, error: productReadError } = await supabase.from("ejecucion_productos")
    .select("id").eq("ejecucion_id", execution.id).eq("organizacion_id", execution.organizacion_id).is("eliminado_en", null);
  if (productReadError) return NextResponse.json({ error: productReadError.message }, { status: 409 });
  const storedIds = new Set((storedProducts ?? []).map((product) => product.id));
  if (input.data.products.length !== storedIds.size || input.data.products.some((product) => !storedIds.has(product.id))) {
    return NextResponse.json({ error: "Uno de los productos no pertenece a este registro." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const { error: executionError } = await supabase.from("actividades_ejecutadas").update({
    resultado: input.data.outcome,
    fecha_ejecucion: input.data.executionDate,
    fecha_estimada: input.data.estimatedDate,
    reportado_por: optionalText(input.data.responsibleName),
    area_m2: input.data.areaM2 ?? null,
    hora: input.data.hour ?? null,
    volumen_solucion_l: input.data.solutionVolumeL ?? null,
    metodo: optionalText(input.data.method),
    equipo: optionalText(input.data.equipment),
    clima: optionalText(input.data.weather),
    motivo_desviacion: optionalText(input.data.deviationReason),
    notas: optionalText(input.data.note),
    responsable_id: execution.responsable_id ?? auth.user.id,
    actualizado_en: now,
  }).eq("id", execution.id).eq("organizacion_id", execution.organizacion_id);
  if (executionError) return NextResponse.json({ error: executionError.message }, { status: 409 });

  for (const product of input.data.products) {
    const { error } = await supabase.from("ejecucion_productos").update({
      aplicado: product.applied,
      cantidad: product.applied ? product.amount ?? null : null,
      unidad: product.applied ? optionalText(product.unit) : null,
      cantidad_normalizada: product.applied ? normalizedAmount(product.amount, product.unit) : null,
      motivo_no_aplicado: product.applied ? null : optionalText(product.reason),
      motivo_sustitucion: optionalText(product.substitutionReason),
      actualizado_en: now,
    }).eq("id", product.id).eq("ejecucion_id", execution.id).eq("organizacion_id", execution.organizacion_id);
    if (error) return NextResponse.json({ error: `No se pudo actualizar un producto: ${error.message}` }, { status: 409 });
  }

  const productComplete = input.data.products.every((product) => product.applied
    ? product.amount != null && Boolean(product.unit)
    : Boolean(product.reason));
  const activityComplete = input.data.outcome === "no_realizada"
    ? Boolean(input.data.note || input.data.deviationReason) && productComplete
    : input.data.areaM2 != null && Boolean(input.data.method) && productComplete;
  const complete = !input.data.estimatedDate && activityComplete;
  const { error: completeError } = await supabase.from("actividades_ejecutadas")
    .update({ registro_completo: complete, actualizado_en: now })
    .eq("id", execution.id).eq("organizacion_id", execution.organizacion_id);
  if (completeError) return NextResponse.json({ error: completeError.message }, { status: 409 });

  async function resolvePending(fields: string[], resolution: string) {
    await supabase.from("pendientes").update({
      estado: "resuelto", valor_resolucion: resolution, resuelto_por: userId, resuelto_en: now, actualizado_en: now,
    }).eq("organizacion_id", organizationId).eq("ejecucion_id", executionId)
      .in("dato_faltante", fields).in("estado", ["pendiente", "por_confirmar"]).is("eliminado_en", null);
  }
  if (!input.data.estimatedDate) await resolvePending(["fecha_ejecucion"], input.data.executionDate);
  if (productComplete) await resolvePending(["cantidad_producto"], "Cantidades de productos confirmadas");
  if (complete) await resolvePending(["detalle_ejecucion"], "Registro detallado completo");
  if (!complete) {
    const { data: openDetail } = await supabase.from("pendientes").select("id")
      .eq("organizacion_id", organizationId).eq("ejecucion_id", executionId).eq("dato_faltante", "detalle_ejecucion")
      .in("estado", ["pendiente", "por_confirmar"]).is("eliminado_en", null).limit(1).maybeSingle();
    if (!openDetail) {
      const activityRelation = execution.actividades_planificadas as unknown as { nombre: string } | { nombre: string }[] | null;
      const activityName = Array.isArray(activityRelation) ? activityRelation[0]?.nombre : activityRelation?.nombre;
      await supabase.from("pendientes").insert({
        organizacion_id: organizationId, lote_id: execution.lote_id,
        tema: `Completar detalle de ${activityName ?? "la actividad"}`, tipo: "operativo", dato_faltante: "detalle_ejecucion",
        prioridad: "media", ejecucion_id: executionId, responsable_id: userId,
        accion_recomendada: "Confirmar área trabajada, método y cantidades reales desde el registro de origen.",
        estado: "pendiente", generado_automaticamente: true,
      });
    }
  }

  return NextResponse.json({ updated: true, complete });
}
