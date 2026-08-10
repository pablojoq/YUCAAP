import { NextResponse } from "next/server";
import { z } from "zod";
import { costMutationSchema, type CostMutationInput } from "@/lib/domain/schemas";
import { serverSupabase } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof serverSupabase>>;

async function ownerContext(supabase: Supabase, lotId: string, userId: string) {
  const { data: lot } = await supabase.from("lotes").select("id, organizacion_id")
    .eq("id", lotId).is("eliminado_en", null).maybeSingle();
  if (!lot) return null;
  const { data: membership } = await supabase.from("miembros_organizacion").select("id")
    .eq("organizacion_id", lot.organizacion_id).eq("usuario_id", userId).eq("rol", "propietario")
    .eq("activo", true).is("eliminado_en", null).maybeSingle();
  return membership ? { lotId: lot.id, organizationId: lot.organizacion_id } : null;
}

async function validateExecution(supabase: Supabase, executionId: string | undefined, lotId: string, organizationId: string) {
  if (!executionId) return true;
  const { data } = await supabase.from("actividades_ejecutadas").select("id")
    .eq("id", executionId).eq("lote_id", lotId).eq("organizacion_id", organizationId).is("eliminado_en", null).maybeSingle();
  return Boolean(data);
}

async function syncPending(
  supabase: Supabase,
  cost: { id: string; description: string; state: CostMutationInput["state"]; lotId: string; organizationId: string },
  userId: string,
) {
  const now = new Date().toISOString();
  const { data: open } = await supabase.from("pendientes").select("id")
    .eq("organizacion_id", cost.organizationId).eq("costo_id", cost.id).eq("dato_faltante", "monto_costo")
    .in("estado", ["pendiente", "por_confirmar"]).is("eliminado_en", null).limit(1).maybeSingle();
  if (cost.state === "por_confirmar" && !open) {
    return supabase.from("pendientes").insert({
      organizacion_id: cost.organizationId, lote_id: cost.lotId, costo_id: cost.id,
      tema: `Confirmar monto de ${cost.description}`, tipo: "financiero", dato_faltante: "monto_costo",
      prioridad: "media", responsable_id: userId, accion_recomendada: "Editar el gasto cuando se conozca el monto final.",
      estado: "por_confirmar", generado_automaticamente: true,
    });
  }
  if (cost.state !== "por_confirmar" && open) {
    return supabase.from("pendientes").update({
      estado: "resuelto", valor_resolucion: "Monto del gasto confirmado", resuelto_por: userId,
      resuelto_en: now, actualizado_en: now,
    }).eq("id", open.id);
  }
  return { error: null };
}

export async function POST(request: Request) {
  const input = costMutationSchema.safeParse(await request.json());
  if (!input.success) return NextResponse.json({ error: input.error.issues[0]?.message ?? "Gasto inválido." }, { status: 400 });
  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const context = await ownerContext(supabase, input.data.lotId, auth.user.id);
  if (!context) return NextResponse.json({ error: "Solo el propietario puede registrar gastos." }, { status: 403 });
  if (!await validateExecution(supabase, input.data.executionId, context.lotId, context.organizationId)) {
    return NextResponse.json({ error: "La actividad escogida no pertenece a este lote." }, { status: 409 });
  }
  const { data: cost, error } = await supabase.from("costos").insert({
    organizacion_id: context.organizationId, lote_id: context.lotId, descripcion: input.data.description,
    categoria: input.data.category, monto: input.data.amount ?? 0, moneda: "CRC", ejecucion_id: input.data.executionId ?? null,
    fecha_gasto: input.data.expenseDate, estado: input.data.state, notas: input.data.note ?? null, es_grupo: false,
  }).select("id").single();
  if (error || !cost) return NextResponse.json({ error: error?.message ?? "No se pudo guardar el gasto." }, { status: 409 });
  const pending = await syncPending(supabase, {
    id: cost.id, description: input.data.description, state: input.data.state,
    lotId: context.lotId, organizationId: context.organizationId,
  }, auth.user.id);
  if (pending.error) return NextResponse.json({ error: `El gasto se guardó, pero falló su pendiente: ${pending.error.message}` }, { status: 409 });
  return NextResponse.json({ id: cost.id }, { status: 201 });
}

export async function PATCH(request: Request) {
  const input = costMutationSchema.safeParse(await request.json());
  if (!input.success || !input.data.id) return NextResponse.json({ error: input.error?.issues[0]?.message ?? "Gasto inválido." }, { status: 400 });
  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { data: stored } = await supabase.from("costos").select("id, lote_id, organizacion_id, ejecucion_producto_id")
    .eq("id", input.data.id).is("eliminado_en", null).maybeSingle();
  if (!stored || stored.lote_id !== input.data.lotId) return NextResponse.json({ error: "Gasto no disponible." }, { status: 404 });
  const context = await ownerContext(supabase, stored.lote_id, auth.user.id);
  if (!context) return NextResponse.json({ error: "Solo el propietario puede modificar gastos." }, { status: 403 });
  if (!await validateExecution(supabase, input.data.executionId, context.lotId, context.organizationId)) {
    return NextResponse.json({ error: "La actividad escogida no pertenece a este lote." }, { status: 409 });
  }
  const now = new Date().toISOString();
  const { error } = await supabase.from("costos").update({
    descripcion: input.data.description, categoria: input.data.category, monto: input.data.amount ?? 0,
    ejecucion_id: input.data.executionId ?? null, fecha_gasto: input.data.expenseDate,
    estado: input.data.state, notas: input.data.note ?? null, actualizado_en: now,
  }).eq("id", stored.id).eq("organizacion_id", context.organizationId);
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  if (stored.ejecucion_producto_id) {
    const { error: productCostError } = await supabase.from("ejecucion_productos").update({
      costo_calculado: input.data.amount ?? 0,
      costo_estado: input.data.state,
      actualizado_en: now,
    }).eq("id", stored.ejecucion_producto_id).eq("organizacion_id", context.organizationId);
    if (productCostError) {
      return NextResponse.json({ error: `El gasto se guardó, pero no se pudo actualizar el producto: ${productCostError.message}` }, { status: 409 });
    }
  }
  const pending = await syncPending(supabase, {
    id: stored.id, description: input.data.description, state: input.data.state,
    lotId: context.lotId, organizationId: context.organizationId,
  }, auth.user.id);
  if (pending.error) return NextResponse.json({ error: pending.error.message }, { status: 409 });
  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const id = z.string().uuid().safeParse(new URL(request.url).searchParams.get("id"));
  if (!id.success) return NextResponse.json({ error: "Gasto inválido." }, { status: 400 });
  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { data: stored } = await supabase.from("costos").select("id, lote_id, organizacion_id, descripcion")
    .eq("id", id.data).is("eliminado_en", null).maybeSingle();
  if (!stored) return NextResponse.json({ error: "Gasto no disponible." }, { status: 404 });
  const context = await ownerContext(supabase, stored.lote_id, auth.user.id);
  if (!context) return NextResponse.json({ error: "Solo el propietario puede retirar gastos." }, { status: 403 });
  const now = new Date().toISOString();
  const { error } = await supabase.from("costos").update({ eliminado_en: now, actualizado_en: now })
    .eq("id", stored.id).eq("organizacion_id", context.organizationId);
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  await supabase.from("pendientes").update({
    estado: "no_aplica", valor_resolucion: `Gasto retirado: ${stored.descripcion}`, resuelto_por: auth.user.id,
    resuelto_en: now, actualizado_en: now,
  }).eq("organizacion_id", context.organizationId).eq("costo_id", stored.id)
    .in("estado", ["pendiente", "por_confirmar"]).is("eliminado_en", null);
  return NextResponse.json({ archived: true });
}
