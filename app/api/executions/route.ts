import { NextResponse } from "next/server";
import { quickExecutionSchema } from "@/lib/domain/schemas";
import { adminSupabase } from "@/lib/supabase/admin";
import { serverSupabase } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const parsed = quickExecutionSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Registro inválido." }, { status: 400 });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return NextResponse.json({ id: parsed.data.clientId, demo: true }, { status: 201 });

  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const { data: planned, error: plannedError } = await supabase.from("actividades_planificadas")
    .select("id, organizacion_id, lote_id, nombre").eq("id", parsed.data.plannedActivityId).is("eliminado_en", null).single();
  if (plannedError || !planned) return NextResponse.json({ error: "Actividad no disponible." }, { status: 404 });

  const { data: membership } = await supabase.from("miembros_organizacion").select("id")
    .eq("organizacion_id", planned.organizacion_id).eq("usuario_id", auth.user.id).eq("activo", true).is("eliminado_en", null).maybeSingle();
  if (!membership) return NextResponse.json({ error: "No perteneces a la organización del lote." }, { status: 403 });

  const { data: existing } = await supabase.from("actividades_ejecutadas").select("id")
    .eq("organizacion_id", planned.organizacion_id).eq("client_id", parsed.data.clientId).maybeSingle();
  if (existing) return NextResponse.json({ id: existing.id, idempotent: true });

  const admin = adminSupabase();
  const plannedIds = parsed.data.products.flatMap((product) => product.plannedProductId ? [product.plannedProductId] : []);
  const catalogIds = parsed.data.products.flatMap((product) => product.productId ? [product.productId] : []);
  const { data: plannedProducts } = plannedIds.length ? await supabase.from("planificada_productos")
    .select("id, producto_id, productos(nombre_comercial)").eq("organizacion_id", planned.organizacion_id)
    .eq("planificada_id", planned.id).in("id", plannedIds) : { data: [] };
  const { data: catalogProducts } = catalogIds.length ? await supabase.from("productos")
    .select("id, nombre_comercial").eq("organizacion_id", planned.organizacion_id).eq("estado", "activo").in("id", catalogIds) : { data: [] };
  const plannedMap = new Map((plannedProducts ?? []).map((product) => [product.id, product]));
  const catalogMap = new Map((catalogProducts ?? []).map((product) => [product.id, product]));
  const resolved = [];

  for (const product of parsed.data.products) {
    if (product.plannedProductId) {
      const match = plannedMap.get(product.plannedProductId);
      if (!match) return NextResponse.json({ error: "Uno de los productos planificados ya no está disponible." }, { status: 409 });
      const relation = match.productos as unknown as { nombre_comercial: string } | { nombre_comercial: string }[] | null;
      const productName = Array.isArray(relation) ? relation[0]?.nombre_comercial : relation?.nombre_comercial;
      resolved.push({ input: product, productId: match.producto_id, plannedId: match.id, name: productName ?? "Producto", newCatalog: false });
      continue;
    }
    if (product.productId) {
      const match = catalogMap.get(product.productId);
      if (!match) return NextResponse.json({ error: "El producto escogido no pertenece al catálogo activo." }, { status: 409 });
      resolved.push({ input: product, productId: match.id, plannedId: null, name: match.nombre_comercial, newCatalog: false });
      continue;
    }
    if (product.newProduct) {
      const draft = product.newProduct;
      const { data: sameName } = await admin.from("productos").select("id, nombre_comercial")
        .eq("organizacion_id", planned.organizacion_id).ilike("nombre_comercial", draft.name).is("eliminado_en", null).limit(1).maybeSingle();
      let stored = sameName;
      let created = false;
      if (!stored) {
        const volume = ["ml", "cc", "L"].includes(draft.applicationUnit);
        const { data, error } = await admin.from("productos").insert({
          organizacion_id: planned.organizacion_id,
          nombre_comercial: draft.name,
          categoria: draft.category,
          ingrediente_activo: draft.ingredient || "Por confirmar",
          formulacion: draft.formulation || null,
          dimension: volume ? "volumen" : "masa",
          unidad_base: volume ? "ml" : "g",
          composicion_nutrientes: { _captura_campo: { creado_por: auth.user.id, creado_en: new Date().toISOString(), unidad_declarada: draft.applicationUnit } },
          estado: "activo",
        }).select("id, nombre_comercial").single();
        if (error || !data) return NextResponse.json({ error: error?.message ?? "No se pudo crear el producto." }, { status: 409 });
        stored = data;
        created = true;
      }
      resolved.push({ input: product, productId: stored.id, plannedId: null, name: stored.nombre_comercial, newCatalog: created });
    }
  }

  const payload = {
    organizacion_id: planned.organizacion_id, lote_id: planned.lote_id, planificada_id: planned.id,
    client_id: parsed.data.clientId, resultado: parsed.data.outcome, fecha_ejecucion: parsed.data.executionDate,
    fecha_estimada: parsed.data.estimatedDate, responsable_id: auth.user.id, registrado_por: auth.user.id,
    registro_indirecto: false, duracion_registro_seg: parsed.data.durationSeconds, notas: parsed.data.note,
    registro_completo: false,
  };
  const { data: execution, error: executionError } = await supabase.from("actividades_ejecutadas").insert(payload).select("id").single();
  if (executionError || !execution) return NextResponse.json({ error: executionError?.message ?? "No se pudo guardar la ejecución." }, { status: 409 });

  if (resolved.length) {
    const rows = resolved.map(({ input, productId, plannedId }) => ({
      organizacion_id: planned.organizacion_id,
      ejecucion_id: execution.id,
      producto_id: productId,
      producto_planificado_id: plannedId,
      aplicado: input.applied,
      motivo_no_aplicado: input.applied ? null : input.reason,
      motivo_sustitucion: plannedId ? null : input.substitutionReason ?? "Producto agregado durante el registro",
      cantidad: input.applied ? input.actualAmount ?? null : null,
      unidad: input.applied ? input.unit ?? null : null,
    }));
    const { error } = await supabase.from("ejecucion_productos").insert(rows);
    if (error) return NextResponse.json({ error: `La ejecución se guardó, pero fallaron sus productos: ${error.message}` }, { status: 409 });
  }

  const pendingRows = [];
  if (parsed.data.estimatedDate) pendingRows.push({
    organizacion_id: planned.organizacion_id, lote_id: planned.lote_id, tema: "Confirmar fecha de ejecución", tipo: "operativo",
    dato_faltante: "fecha_ejecucion", prioridad: "media", ejecucion_id: execution.id, responsable_id: auth.user.id,
    estado: "pendiente", generado_automaticamente: true,
  });
  pendingRows.push({
    organizacion_id: planned.organizacion_id, lote_id: planned.lote_id, tema: `Completar detalle de ${planned.nombre}`, tipo: "operativo",
    dato_faltante: "detalle_ejecucion", prioridad: "media", ejecucion_id: execution.id, responsable_id: auth.user.id,
    accion_recomendada: "Confirmar área trabajada, método y cantidades reales desde el registro de origen.",
    estado: "pendiente", generado_automaticamente: true,
  });
  for (const product of resolved) {
    if (product.newCatalog) pendingRows.push({
      organizacion_id: planned.organizacion_id, lote_id: planned.lote_id, tema: `Completar ficha de ${product.name}`, tipo: "producto",
      dato_faltante: "ficha_producto", prioridad: "media", ejecucion_id: execution.id, producto_id: product.productId,
      responsable_id: auth.user.id, accion_recomendada: "Confirmar ingrediente, formulación, dosis y ficha técnica.",
      estado: "por_confirmar", generado_automaticamente: true,
    });
    if (product.input.applied && product.input.actualAmount == null) pendingRows.push({
      organizacion_id: planned.organizacion_id, lote_id: planned.lote_id, tema: `Confirmar cantidad aplicada de ${product.name}`, tipo: "producto",
      dato_faltante: "cantidad_producto", prioridad: "media", ejecucion_id: execution.id, producto_id: product.productId,
      responsable_id: auth.user.id, accion_recomendada: "Completar cantidad y unidad utilizadas.",
      estado: "pendiente", generado_automaticamente: true,
    });
  }
  if (pendingRows.length) await supabase.from("pendientes").insert(pendingRows);
  return NextResponse.json({ id: execution.id, products: resolved.length, newProducts: resolved.filter((product) => product.newCatalog).length }, { status: 201 });
}
