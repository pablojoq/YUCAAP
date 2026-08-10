import { NextResponse } from "next/server";
import { executionDetailsSchema } from "@/lib/domain/schemas";
import { calculateLaborAmount, normalizedMeasurement } from "@/lib/domain/field-inputs";
import { adminSupabase } from "@/lib/supabase/admin";
import { serverSupabase } from "@/lib/supabase/server";

type PriceRow = {
  id: string;
  cantidad: number | string;
  unidad: string;
  precio_total: number | string;
  origen: "compra" | "cotizacion" | "estimado";
};

function optionalText(value?: string) {
  return value?.trim() || null;
}

function normalizedAmount(amount?: number, unit?: string) {
  return normalizedMeasurement(amount, unit)?.value ?? null;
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
    .select("id, organizacion_id, lote_id, planificada_id, responsable_id, actividades_planificadas(nombre, planificada_productos(dosis_tipo))")
    .eq("id", id).is("eliminado_en", null).maybeSingle();
  if (!execution) return NextResponse.json({ error: "Registro no disponible." }, { status: 404 });
  const { data: membership } = await supabase.from("miembros_organizacion").select("id, rol")
    .eq("organizacion_id", execution.organizacion_id).eq("usuario_id", auth.user.id).eq("activo", true).is("eliminado_en", null).maybeSingle();
  if (!membership) return NextResponse.json({ error: "No perteneces a la organización del lote." }, { status: 403 });
  const userId = auth.user.id;
  const organizationId = execution.organizacion_id;
  const executionId = execution.id;
  const lotId = execution.lote_id;
  const activityRelation = execution.actividades_planificadas as unknown as {
    nombre: string; planificada_productos: { dosis_tipo: string }[] | null;
  } | { nombre: string; planificada_productos: { dosis_tipo: string }[] | null }[] | null;
  const activity = Array.isArray(activityRelation) ? activityRelation[0] : activityRelation;
  const activityName = activity?.nombre ?? "Actividad";
  const plannedBases = activity?.planificada_productos?.map((product) => product.dosis_tipo) ?? [];
  const mixingRequired = plannedBases.some((basis) => basis === "concentracion_mezcla" || basis === "tanque");
  const populationRequired = plannedBases.includes("planta");

  const { data: lot } = await supabase.from("lotes").select("area_m2, plantas_reales, plantas_teoricas")
    .eq("id", execution.lote_id).eq("organizacion_id", execution.organizacion_id).is("eliminado_en", null).maybeSingle();
  if (!lot) return NextResponse.json({ error: "Lote no disponible." }, { status: 404 });
  if (input.data.areaM2 != null && input.data.areaM2 > Number(lot.area_m2)) {
    return NextResponse.json({ error: `El área trabajada no puede superar ${Number(lot.area_m2).toLocaleString("es-CR")} m².` }, { status: 400 });
  }
  const lotPlants = Number(lot.plantas_reales ?? lot.plantas_teoricas ?? 0);
  if (input.data.plantsTreated != null && lotPlants > 0 && input.data.plantsTreated > lotPlants) {
    return NextResponse.json({ error: `Las plantas tratadas no pueden superar la población del lote (${lotPlants.toLocaleString("es-CR")}).` }, { status: 400 });
  }

  const { data: storedProducts, error: productReadError } = await supabase.from("ejecucion_productos")
    .select("id, producto_id, precio_id, costo_calculado, costo_estado, productos(nombre_comercial)")
    .eq("ejecucion_id", execution.id).eq("organizacion_id", execution.organizacion_id).is("eliminado_en", null);
  if (productReadError) return NextResponse.json({ error: productReadError.message }, { status: 409 });
  const storedIds = new Set((storedProducts ?? []).map((product) => product.id));
  if (input.data.products.length !== storedIds.size || input.data.products.some((product) => !storedIds.has(product.id))) {
    return NextResponse.json({ error: "Uno de los productos no pertenece a este registro." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const totalSolutionVolume = input.data.tankCount != null && input.data.tankCapacityL != null
    ? input.data.tankCount * input.data.tankCapacityL
    : input.data.solutionVolumeL;
  const { error: executionError } = await supabase.from("actividades_ejecutadas").update({
    resultado: input.data.outcome,
    fecha_ejecucion: input.data.executionDate,
    fecha_estimada: input.data.estimatedDate,
    reportado_por: optionalText(input.data.responsibleName),
    area_m2: input.data.areaM2 ?? null,
    plantas_tratadas: input.data.plantsTreated ?? null,
    hora: input.data.hour ?? null,
    volumen_solucion_l: totalSolutionVolume ?? null,
    numero_tanques: input.data.tankCount ?? null,
    capacidad_tanque_l: input.data.tankCapacityL ?? null,
    trabajadores: input.data.workMode === "ninguno" ? null : input.data.workers ?? null,
    trabajo_cantidad: input.data.workMode === "ninguno" ? null : input.data.workMode === "fijo" ? 1 : input.data.workQuantity ?? null,
    trabajo_unidad: input.data.workMode === "ninguno" ? null : input.data.workMode,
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

  const admin = adminSupabase();
  async function closeFinancialPending(costId: string, resolution: string, state: "resuelto" | "no_aplica" = "resuelto") {
    const { error } = await admin.from("pendientes").update({
      estado: state, valor_resolucion: resolution, resuelto_por: userId, resuelto_en: now, actualizado_en: now,
    }).eq("organizacion_id", organizationId).eq("costo_id", costId)
      .in("estado", ["pendiente", "por_confirmar"]).is("eliminado_en", null);
    if (error) throw new Error(`No se pudo cerrar un pendiente financiero: ${error.message}`);
  }

  async function ensureFinancialPending(costId: string, topic: string, field: string, productId?: string) {
    const { data: open, error: readError } = await admin.from("pendientes").select("id")
      .eq("organizacion_id", organizationId).eq("costo_id", costId).eq("dato_faltante", field)
      .in("estado", ["pendiente", "por_confirmar"]).is("eliminado_en", null).limit(1).maybeSingle();
    if (readError) throw new Error(`No se pudo consultar el pendiente financiero: ${readError.message}`);
    if (!open) {
      const { error } = await admin.from("pendientes").insert({
        organizacion_id: organizationId, lote_id: lotId, ejecucion_id: executionId, costo_id: costId,
        producto_id: productId ?? null, tema: topic, tipo: "financiero", dato_faltante: field,
        prioridad: "media", responsable_id: userId, accion_recomendada: "Confirmar precio o tarifa desde el costo generado por la actividad.",
        estado: "por_confirmar", generado_automaticamente: true,
      });
      if (error) throw new Error(`No se pudo crear el pendiente financiero: ${error.message}`);
    }
  }

  try {
  const storedProductMap = new Map((storedProducts ?? []).map((product) => [product.id, product]));
  for (const product of input.data.products) {
    const stored = storedProductMap.get(product.id);
    if (!stored) continue;
    const relation = stored.productos as unknown as { nombre_comercial: string } | { nombre_comercial: string }[] | null;
    const productName = (Array.isArray(relation) ? relation[0]?.nombre_comercial : relation?.nombre_comercial) ?? "Producto";
    const { data: existingCost, error: existingCostError } = await admin.from("costos")
      .select("id, monto, estado, costo_unitario")
      .eq("organizacion_id", organizationId).eq("ejecucion_producto_id", stored.id)
      .eq("origen", "ejecucion").is("eliminado_en", null).limit(1).maybeSingle();
    if (existingCostError) throw new Error(`No se pudo consultar el costo de ${productName}: ${existingCostError.message}`);

    if (!product.applied) {
      if (existingCost) {
        const { error } = await admin.from("costos").update({ eliminado_en: now, actualizado_en: now }).eq("id", existingCost.id);
        if (error) throw new Error(`No se pudo retirar el costo de ${productName}: ${error.message}`);
        await closeFinancialPending(existingCost.id, "Producto no aplicado", "no_aplica");
      }
      const { error } = await admin.from("ejecucion_productos").update({ precio_id: null, costo_calculado: null, costo_estado: null, actualizado_en: now }).eq("id", stored.id);
      if (error) throw new Error(`No se pudo limpiar el costo de ${productName}: ${error.message}`);
      continue;
    }

    const actual = normalizedMeasurement(product.amount, product.unit);
    let price: PriceRow | null = null;
    if (stored.precio_id) {
      const { data, error } = await admin.from("precios_producto").select("id, cantidad, unidad, precio_total, origen")
        .eq("id", stored.precio_id).eq("producto_id", stored.producto_id).is("eliminado_en", null).maybeSingle();
      if (error) throw new Error(`No se pudo consultar el precio de ${productName}: ${error.message}`);
      price = data as unknown as PriceRow | null;
    } else {
      const { data, error } = await admin.from("precios_producto").select("id, cantidad, unidad, precio_total, origen")
        .eq("organizacion_id", organizationId).eq("producto_id", stored.producto_id)
        .lte("fecha", input.data.executionDate).is("eliminado_en", null).order("fecha", { ascending: false }).limit(1).maybeSingle();
      if (error) throw new Error(`No se pudo consultar el precio de ${productName}: ${error.message}`);
      price = data as unknown as PriceRow | null;
    }
    const priceQuantity = price ? normalizedMeasurement(Number(price.cantidad), price.unidad) : null;
    const compatiblePrice = actual && price && priceQuantity && actual.dimension === priceQuantity.dimension && priceQuantity.value > 0;
    let costAmount: number | null = compatiblePrice
      ? Math.round(actual.value * (Number(price!.precio_total) / priceQuantity!.value))
      : null;
    let costState: "real" | "estimado" | "por_confirmar" = compatiblePrice
      ? price!.origen === "compra" ? "real" : "estimado"
      : "por_confirmar";
    let unitCost = costAmount != null && product.amount ? costAmount / product.amount : null;
    if (costAmount == null && existingCost && existingCost.estado !== "por_confirmar") {
      costAmount = Number(existingCost.monto);
      costState = existingCost.estado as "real" | "estimado";
      unitCost = existingCost.costo_unitario == null ? null : Number(existingCost.costo_unitario);
    }
    const costPayload = {
      organizacion_id: organizationId, lote_id: execution.lote_id, descripcion: `Producto · ${productName}`,
      categoria: "producto", monto: costAmount ?? 0, moneda: "CRC", ejecucion_id: executionId,
      producto_id: stored.producto_id, ejecucion_producto_id: stored.id, cantidad: product.amount ?? null,
      unidad: product.unit ?? null, costo_unitario: unitCost, fecha_gasto: input.data.executionDate,
      estado: costState, notas: costState === "estimado" ? "Calculado con un precio estimado o cotizado." : null,
      origen: "ejecucion", es_grupo: false, actualizado_en: now,
    };
    let costId = existingCost?.id;
    if (existingCost) {
      const { error } = await admin.from("costos").update(costPayload).eq("id", existingCost.id);
      if (error) throw new Error(`No se pudo actualizar el costo de ${productName}: ${error.message}`);
    } else {
      const { data, error } = await admin.from("costos").insert(costPayload).select("id").single();
      if (error) throw new Error(`No se pudo crear el costo de ${productName}: ${error.message}`);
      costId = data?.id;
    }
    const { error: productCostError } = await admin.from("ejecucion_productos").update({
      precio_id: compatiblePrice ? price!.id : stored.precio_id,
      costo_calculado: costAmount,
      costo_estado: costState,
      actualizado_en: now,
    }).eq("id", stored.id);
    if (productCostError) throw new Error(`No se pudo vincular el costo de ${productName}: ${productCostError.message}`);
    if (costId) {
      if (costState === "por_confirmar") await ensureFinancialPending(costId, `Confirmar precio de ${productName}`, "precio_producto", stored.producto_id);
      else await closeFinancialPending(costId, "Costo del producto calculado desde la ejecución");
    }
  }

  const { data: existingLabor, error: existingLaborError } = await admin.from("costos").select("id, monto, estado, costo_unitario")
    .eq("organizacion_id", organizationId).eq("ejecucion_id", executionId).eq("categoria", "mano_obra")
    .eq("origen", "ejecucion").is("eliminado_en", null).limit(1).maybeSingle();
  if (existingLaborError) throw new Error(`No se pudo consultar el costo de mano de obra: ${existingLaborError.message}`);
  if (input.data.workMode === "ninguno") {
    if (existingLabor) {
      const { error } = await admin.from("costos").update({ eliminado_en: now, actualizado_en: now }).eq("id", existingLabor.id);
      if (error) throw new Error(`No se pudo retirar el costo de mano de obra: ${error.message}`);
      await closeFinancialPending(existingLabor.id, "La ejecución no reportó mano de obra", "no_aplica");
    }
  } else {
    const submittedRate = membership.rol === "propietario" ? input.data.laborUnitPrice : undefined;
    const effectiveRate = submittedRate ?? (existingLabor?.costo_unitario == null ? undefined : Number(existingLabor.costo_unitario));
    let laborAmount = calculateLaborAmount({
      mode: input.data.workMode, workers: input.data.workers, quantity: input.data.workQuantity, unitPrice: effectiveRate,
    });
    let laborState: "real" | "por_confirmar" = laborAmount == null ? "por_confirmar" : "real";
    if (laborAmount == null && existingLabor && existingLabor.estado === "real") {
      laborAmount = Number(existingLabor.monto);
      laborState = "real";
    }
    const quantity = input.data.workMode === "fijo" ? 1 : (input.data.workers ?? 0) * (input.data.workQuantity ?? 0);
    const laborPayload = {
      organizacion_id: organizationId, lote_id: execution.lote_id, descripcion: `Mano de obra · ${activityName}`,
      categoria: "mano_obra", monto: laborAmount ?? 0, moneda: "CRC", ejecucion_id: executionId,
      cantidad: quantity || null, unidad: input.data.workMode === "fijo" ? "servicio" : `${input.data.workMode}-persona`,
      costo_unitario: effectiveRate ?? null, personas: input.data.workers ?? null, fecha_gasto: input.data.executionDate,
      estado: laborState, notas: null, origen: "ejecucion", es_grupo: false, actualizado_en: now,
    };
    let laborCostId = existingLabor?.id;
    if (existingLabor) {
      const { error } = await admin.from("costos").update(laborPayload).eq("id", existingLabor.id);
      if (error) throw new Error(`No se pudo actualizar el costo de mano de obra: ${error.message}`);
    }
    else {
      const { data, error } = await admin.from("costos").insert(laborPayload).select("id").single();
      if (error) throw new Error(`No se pudo crear el costo de mano de obra: ${error.message}`);
      laborCostId = data?.id;
    }
    if (laborCostId) {
      if (laborState === "por_confirmar") await ensureFinancialPending(laborCostId, `Confirmar tarifa de mano de obra · ${activityName}`, "tarifa_mano_obra");
      else await closeFinancialPending(laborCostId, "Costo de mano de obra calculado desde la ejecución");
    }
  }
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? `La ejecución se guardó, pero falló el cálculo de costos: ${error.message}` : "Falló el cálculo de costos.",
    }, { status: 409 });
  }

  const productComplete = input.data.products.every((product) => product.applied
    ? product.amount != null && Boolean(product.unit)
    : Boolean(product.reason));
  const activityComplete = input.data.outcome === "no_realizada"
    ? Boolean(input.data.note || input.data.deviationReason) && productComplete
    : input.data.areaM2 != null && productComplete
      && (!mixingRequired || (input.data.tankCount != null && input.data.tankCapacityL != null))
      && (!populationRequired || input.data.plantsTreated != null);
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
      await supabase.from("pendientes").insert({
        organizacion_id: organizationId, lote_id: execution.lote_id,
        tema: `Completar detalle de ${activityName}`, tipo: "operativo", dato_faltante: "detalle_ejecucion",
        prioridad: "media", ejecucion_id: executionId, responsable_id: userId,
        accion_recomendada: "Confirmar cobertura y cantidades reales desde el registro de origen.",
        estado: "pendiente", generado_automaticamente: true,
      });
    }
  }

  return NextResponse.json({ updated: true, complete });
}
