import { NextResponse } from "next/server";
import { resolvePendingSchema } from "@/lib/domain/schemas";
import { serverSupabase } from "@/lib/supabase/server";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const input = resolvePendingSchema.safeParse(await request.json());
  if (!input.success) return NextResponse.json({ error: "Escribe el dato que resuelve el pendiente." }, { status: 400 });
  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const { data: pending } = await supabase
    .from("pendientes")
    .select("id, dato_faltante, ejecucion_id, estado")
    .eq("id", id)
    .in("estado", ["pendiente", "por_confirmar"])
    .maybeSingle();
  if (!pending) return NextResponse.json({ error: "El pendiente ya no está abierto." }, { status: 404 });

  const value = input.data.value;
  if (pending.ejecucion_id && pending.dato_faltante === "fecha_ejecucion") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NextResponse.json({ error: "Selecciona una fecha válida." }, { status: 400 });
    const { error } = await supabase.from("actividades_ejecutadas").update({ fecha_ejecucion: value, fecha_estimada: false }).eq("id", pending.ejecucion_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  } else {
    return NextResponse.json({ error: "Este tipo de pendiente todavía necesita su editor específico." }, { status: 409 });
  }

  const { error } = await supabase.from("pendientes").update({
    estado: "resuelto",
    valor_resolucion: value,
    resuelto_por: auth.user.id,
    resuelto_en: new Date().toISOString(),
  }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  return NextResponse.json({ resolved: true });
}
