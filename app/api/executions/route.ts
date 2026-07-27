import { NextResponse } from "next/server";
import { quickExecutionSchema } from "@/lib/domain/schemas";
import { serverSupabase } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const parsed = quickExecutionSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return NextResponse.json({ id: parsed.data.clientId, demo: true }, { status: 201 });
  }

  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const { data: planned, error: plannedError } = await supabase
    .from("actividades_planificadas")
    .select("id, organizacion_id, lote_id")
    .eq("id", parsed.data.plannedActivityId)
    .is("eliminado_en", null)
    .single();
  if (plannedError || !planned) {
    return NextResponse.json({ error: "Actividad no disponible." }, { status: 404 });
  }

  const payload = {
    organizacion_id: planned.organizacion_id,
    lote_id: planned.lote_id,
    planificada_id: planned.id,
    client_id: parsed.data.clientId,
    resultado: parsed.data.outcome,
    fecha_ejecucion: parsed.data.executionDate,
    fecha_estimada: parsed.data.estimatedDate,
    responsable_id: auth.user.id,
    registrado_por: auth.user.id,
    registro_indirecto: false,
    duracion_registro_seg: parsed.data.durationSeconds,
    notas: parsed.data.note,
    registro_completo: false,
  };
  const { data: existing } = await supabase
    .from("actividades_ejecutadas")
    .select("id")
    .eq("organizacion_id", planned.organizacion_id)
    .eq("client_id", parsed.data.clientId)
    .maybeSingle();
  if (existing) return NextResponse.json({ id: existing.id, idempotent: true });

  const { data: execution, error } = await supabase
    .from("actividades_ejecutadas")
    .insert(payload)
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });

  if (parsed.data.estimatedDate && execution) {
    await supabase.from("pendientes").insert({
      organizacion_id: planned.organizacion_id,
      lote_id: planned.lote_id,
      tema: "Confirmar fecha de ejecución",
      tipo: "operativo",
      dato_faltante: "fecha_ejecucion",
      prioridad: "media",
      ejecucion_id: execution.id,
      responsable_id: auth.user.id,
      estado: "pendiente",
      generado_automaticamente: true,
    });
  }

  if (execution && parsed.data.products.length) {
    const plannedIds = parsed.data.products.map((product) => product.plannedProductId);
    const { data: plannedProducts } = await supabase
      .from("planificada_productos")
      .select("id, producto_id")
      .in("id", plannedIds);
    const productMap = new Map((plannedProducts ?? []).map((item) => [item.id, item.producto_id]));
    const rows = parsed.data.products.flatMap((product) => {
      const productId = productMap.get(product.plannedProductId);
      if (!productId) return [];
      return [{
        organizacion_id: planned.organizacion_id,
        ejecucion_id: execution.id,
        producto_id: productId,
        producto_planificado_id: product.plannedProductId,
        aplicado: product.applied,
        motivo_no_aplicado: product.applied ? null : product.reason,
        cantidad: product.actualAmount,
        unidad: product.unit,
      }];
    });
    if (rows.length) await supabase.from("ejecucion_productos").insert(rows);
  }
  return NextResponse.json({ id: execution?.id }, { status: 201 });
}
