import { NextResponse } from "next/server";
import { createLotSchema } from "@/lib/domain/schemas";
import { calculatePlannedQuantity } from "@/lib/domain/recipe";
import { generateScheduleDate, theoreticalPlants } from "@/lib/domain/schedule";
import { serverSupabase } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const parsed = createLotSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Datos inválidos." }, { status: 400 });

  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const { data: membership } = await supabase
    .from("miembros_organizacion")
    .select("organizacion_id, rol")
    .eq("usuario_id", auth.user.id)
    .eq("activo", true)
    .is("eliminado_en", null)
    .eq("rol", "propietario")
    .limit(1)
    .maybeSingle();
  if (!membership) return NextResponse.json({ error: "Solo el propietario puede crear lotes." }, { status: 403 });

  const input = parsed.data;
  const { data: program } = await supabase
    .from("programas_base")
    .select("id, nombre, version")
    .eq("organizacion_id", membership.organizacion_id)
    .eq("cultivo", input.crop.toLowerCase())
    .eq("activo", true)
    .is("eliminado_en", null)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!program) return NextResponse.json({ error: `No existe un programa base activo para ${input.crop}.` }, { status: 409 });

  const theoretical = theoreticalPlants(input.areaM2, input.rowDistanceM, input.plantDistanceM);
  const { data: lot, error: lotError } = await supabase.from("lotes").insert({
    organizacion_id: membership.organizacion_id,
    codigo: input.code,
    nombre: input.name,
    cultivo: input.crop.toLowerCase(),
    variedad: input.variety || null,
    variedad_por_confirmar: !input.variety,
    area_m2: input.areaM2,
    distancia_surco_m: input.rowDistanceM,
    distancia_planta_m: input.plantDistanceM,
    plantas_teoricas: theoretical,
    plantas_reales: input.realPlants ?? null,
    fecha_siembra: input.plantingDate,
    estado: "activo",
  }).select("id").single();
  if (lotError || !lot) {
    const duplicate = lotError?.code === "23505";
    return NextResponse.json({ error: duplicate ? "Ya existe un lote con ese código." : lotError?.message ?? "No se pudo crear el lote." }, { status: 409 });
  }

  const { data: baseActivities, error: baseError } = await supabase
    .from("actividades_base")
    .select("id, codigo, nombre, categoria, etapa, tipo_momento, valor_momento, ventana_min_dias, ventana_max_dias, depende_de, condicion_texto, obligatoria, volumen_aplicacion, volumen_aplicacion_unidad")
    .eq("programa_id", program.id)
    .is("eliminado_en", null)
    .order("valor_momento");

  if (baseError || !baseActivities?.length) {
    await supabase.from("lotes").update({ eliminado_en: new Date().toISOString() }).eq("id", lot.id);
    return NextResponse.json({ error: "El programa base no contiene actividades; el lote no fue activado." }, { status: 409 });
  }

  const ids = new Map(baseActivities.map((activity) => [activity.id, crypto.randomUUID()]));
  const plannedRows = baseActivities.map((activity) => {
    const dayOffset = activity.valor_momento ?? 0;
    const targetDate = generateScheduleDate(input.plantingDate, dayOffset);
    return {
      id: ids.get(activity.id),
      organizacion_id: membership.organizacion_id,
      lote_id: lot.id,
      actividad_base_id: activity.id,
      codigo: activity.codigo,
      nombre: activity.nombre,
      categoria: activity.categoria,
      etapa: activity.etapa,
      tipo_momento: activity.tipo_momento,
      valor_momento: activity.valor_momento,
      fecha_objetivo_original: targetDate,
      ventana_min_dias: activity.ventana_min_dias,
      ventana_max_dias: activity.ventana_max_dias,
      fecha_programada: targetDate,
      tipo_disparador: activity.tipo_momento === "dias_siembra" ? "fecha_relativa" : activity.tipo_momento,
      condicion_texto: activity.condicion_texto,
      depende_de: activity.depende_de ? ids.get(activity.depende_de) ?? null : null,
      obligatoria: activity.obligatoria,
      volumen_solucion_l: activity.volumen_aplicacion == null ? null
        : activity.volumen_aplicacion_unidad?.toLowerCase() === "l/ha"
          ? Number(activity.volumen_aplicacion) * input.areaM2 / 10_000
          : activity.volumen_aplicacion_unidad?.toLowerCase() === "l/mezcla"
            ? Number(activity.volumen_aplicacion)
            : null,
      decision: "ninguna",
      origen: "programa_base",
    };
  });

  const { error: scheduleError } = await supabase.from("actividades_planificadas").insert(plannedRows);
  if (scheduleError) {
    await supabase.from("lotes").update({ eliminado_en: new Date().toISOString() }).eq("id", lot.id);
    return NextResponse.json({ error: `No se pudo generar el cronograma: ${scheduleError.message}` }, { status: 409 });
  }

  const { data: baseProducts, error: baseProductsError } = await supabase
    .from("actividad_base_productos")
    .select("actividad_base_id, producto_id, dosis, dosis_unidad, dosis_tipo")
    .in("actividad_base_id", baseActivities.map((activity) => activity.id))
    .is("eliminado_en", null);
  if (baseProductsError) {
    await supabase.from("lotes").update({ eliminado_en: new Date().toISOString() }).eq("id", lot.id);
    return NextResponse.json({ error: `No se pudieron copiar las recetas: ${baseProductsError.message}` }, { status: 409 });
  }

  const plantBase = input.realPlants ?? theoretical;
  const plannedByBase = new Map(plannedRows.map((activity) => [activity.actividad_base_id, activity]));
  const plannedProducts = (baseProducts ?? []).flatMap((recipe) => {
    const activity = plannedByBase.get(recipe.actividad_base_id);
    if (!activity?.id) return [];
    const quantity = calculatePlannedQuantity({
      dose: Number(recipe.dosis),
      doseUnit: recipe.dosis_unidad,
      doseType: recipe.dosis_tipo,
      areaM2: input.areaM2,
      plants: plantBase,
      solutionVolumeL: activity.volumen_solucion_l,
    });
    if (!quantity) return [];
    return [{
      organizacion_id: membership.organizacion_id,
      planificada_id: activity.id,
      producto_id: recipe.producto_id,
      cantidad_original: quantity.value,
      unidad_original: quantity.unit,
      cantidad_normalizada: quantity.normalizedValue,
      unidad_normalizada: quantity.normalizedUnit,
      dosis_tipo: recipe.dosis_tipo,
    }];
  });
  if (plannedProducts.length) {
    const { error: plannedProductError } = await supabase.from("planificada_productos").insert(plannedProducts);
    if (plannedProductError) {
      await supabase.from("lotes").update({ eliminado_en: new Date().toISOString() }).eq("id", lot.id);
      return NextResponse.json({ error: `No se pudieron calcular los productos: ${plannedProductError.message}` }, { status: 409 });
    }
  }

  return NextResponse.json({ id: lot.id, activities: plannedRows.length, products: plannedProducts.length, program: `${program.nombre} v${program.version}` }, { status: 201 });
}
