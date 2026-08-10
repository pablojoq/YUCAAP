import { NextResponse } from "next/server";
import { z } from "zod";
import { productCatalogMutationSchema } from "@/lib/domain/schemas";
import { adminSupabase } from "@/lib/supabase/admin";
import { serverSupabase } from "@/lib/supabase/server";

function technicalFields(applicationUnit: string) {
  const volume = ["ml", "cc", "L"].includes(applicationUnit);
  return { dimension: volume ? "volumen" : "masa", unidad_base: volume ? "ml" : "g" };
}

async function ownerContext() {
  const supabase = await serverSupabase();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: NextResponse.json({ error: "No autenticado." }, { status: 401 }) };
  const { data: membership } = await supabase.from("miembros_organizacion").select("organizacion_id")
    .eq("usuario_id", auth.user.id).eq("rol", "propietario").eq("activo", true).is("eliminado_en", null).limit(1).maybeSingle();
  if (!membership) return { error: NextResponse.json({ error: "Solo el propietario puede modificar el catálogo." }, { status: 403 }) };
  return { organizationId: membership.organizacion_id, userId: auth.user.id };
}

export async function POST(request: Request) {
  const input = productCatalogMutationSchema.safeParse(await request.json());
  if (!input.success) return NextResponse.json({ error: input.error.issues[0]?.message ?? "Producto inválido." }, { status: 400 });
  const context = await ownerContext();
  if (context.error) return context.error;
  const admin = adminSupabase();
  const { data: duplicate } = await admin.from("productos").select("id").eq("organizacion_id", context.organizationId)
    .ilike("nombre_comercial", input.data.name).is("eliminado_en", null).limit(1).maybeSingle();
  if (duplicate) return NextResponse.json({ error: "Ya existe un producto con ese nombre." }, { status: 409 });
  const { data, error } = await admin.from("productos").insert({
    organizacion_id: context.organizationId,
    nombre_comercial: input.data.name,
    categoria: input.data.category,
    ingrediente_activo: input.data.ingredient || "Por confirmar",
    formulacion: input.data.formulation || null,
    ...technicalFields(input.data.applicationUnit),
    composicion_nutrientes: { _captura_catalogo: { creado_por: context.userId, unidad_declarada: input.data.applicationUnit } },
    estado: input.data.state,
  }).select("id").single();
  if (error || !data) return NextResponse.json({ error: error?.message ?? "No se pudo crear el producto." }, { status: 409 });
  return NextResponse.json({ id: data.id }, { status: 201 });
}

export async function PATCH(request: Request) {
  const input = productCatalogMutationSchema.safeParse(await request.json());
  if (!input.success || !input.data.id) return NextResponse.json({ error: "Producto inválido." }, { status: 400 });
  const context = await ownerContext();
  if (context.error) return context.error;
  const admin = adminSupabase();
  const { data: product } = await admin.from("productos").select("id").eq("id", input.data.id)
    .eq("organizacion_id", context.organizationId).is("eliminado_en", null).maybeSingle();
  if (!product) return NextResponse.json({ error: "Producto no disponible." }, { status: 404 });
  const { error } = await admin.from("productos").update({
    nombre_comercial: input.data.name,
    categoria: input.data.category,
    ingrediente_activo: input.data.ingredient || "Por confirmar",
    formulacion: input.data.formulation || null,
    ...technicalFields(input.data.applicationUnit),
    estado: input.data.state,
    actualizado_en: new Date().toISOString(),
  }).eq("id", product.id);
  if (error) return NextResponse.json({ error: error.code === "23505" ? "Ya existe un producto con ese nombre." : error.message }, { status: 409 });
  return NextResponse.json({ updated: true });
}

export async function DELETE(request: Request) {
  const productId = z.string().uuid().safeParse(new URL(request.url).searchParams.get("id"));
  if (!productId.success) return NextResponse.json({ error: "Producto inválido." }, { status: 400 });
  const context = await ownerContext();
  if (context.error) return context.error;
  const admin = adminSupabase();
  const { data: product } = await admin.from("productos").select("id, nombre_comercial")
    .eq("id", productId.data).eq("organizacion_id", context.organizationId).is("eliminado_en", null).maybeSingle();
  if (!product) return NextResponse.json({ error: "El producto ya no está disponible." }, { status: 404 });

  const { count: recipeCount, error: recipeError } = await admin.from("actividad_base_productos")
    .select("id", { count: "exact", head: true })
    .eq("organizacion_id", context.organizationId).eq("producto_id", product.id).is("eliminado_en", null);
  if (recipeError) return NextResponse.json({ error: recipeError.message }, { status: 409 });
  if ((recipeCount ?? 0) > 0) {
    return NextResponse.json({
      error: "Este producto forma parte del programa base. Sustituye primero sus recetas o márcalo como descontinuado.",
    }, { status: 409 });
  }

  const now = new Date().toISOString();
  const { error } = await admin.from("productos").update({
    estado: "descontinuado",
    eliminado_en: now,
    actualizado_en: now,
  }).eq("id", product.id).eq("organizacion_id", context.organizationId);
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });

  await admin.from("pendientes").update({
    estado: "no_aplica",
    valor_resolucion: `Producto retirado del catálogo: ${product.nombre_comercial}`,
    resuelto_por: context.userId,
    resuelto_en: now,
    actualizado_en: now,
  }).eq("organizacion_id", context.organizationId).eq("producto_id", product.id)
    .in("estado", ["pendiente", "por_confirmar"]).is("eliminado_en", null);

  return NextResponse.json({ archived: true });
}
