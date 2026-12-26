import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { serverSupabase } from "@/lib/supabase/server";
import { adminSupabase } from "@/lib/supabase/admin";
import { emailSchema } from "@/lib/auth-rules";
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    id: z.string().uuid(),
    name: z.string().trim().min(2).max(100),
  }),
  z.object({ action: z.literal("select"), farmId: z.string().uuid() }),
  z.object({ action: z.literal("accept"), id: z.string().uuid() }),
  z.object({
    action: z.literal("invite"),
    farmId: z.string().uuid(),
    email: emailSchema,
  }),
  z.object({
    action: z.literal("remove"),
    farmId: z.string().uuid(),
    value: z.string().uuid(),
  }),
  z.object({
    action: z.literal("cancel"),
    farmId: z.string().uuid(),
    value: z.string().uuid(),
  }),
  z.object({
    action: z.literal("role"),
    farmId: z.string().uuid(),
    value: z
      .string()
      .regex(/^[0-9a-f-]{36}:(propietario|tecnico|operador)$/i),
  }),
  z.object({
    action: z.literal("myname"),
    value: z.string().trim().min(2).max(80),
  }),
  z.object({
    action: z.literal("rename"),
    farmId: z.string().uuid(),
    value: z.string().trim().min(2).max(100),
  }),
]);
export async function GET(request: Request) {
  const db = await serverSupabase();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: "Inicia sesión para continuar." },
      { status: 401 },
    );
  const { data: members, error } = await db
    .from("miembros_organizacion")
    .select("organizacion_id,rol,organizaciones(nombre)")
    .eq("usuario_id", user.id)
    .eq("activo", true)
    .is("eliminado_en", null);
  const { data: invitations, error: inviteError } =
    await db.rpc("mis_invitaciones");
  const farmId = new URL(request.url).searchParams.get("farmId");
  let people: unknown[] = [];
  let pending: unknown[] = [];
  if (farmId) {
    const { data, error: peopleError } = await db.rpc("lista_miembros", {
      org: farmId,
    });
    if (peopleError)
      return NextResponse.json(
        { error: "Ya no tienes acceso a esta finca." },
        { status: 403 },
      );
    // Correo de cada miembro (ya se comprobó que quien pregunta pertenece a la finca),
    // para distinguir a quien todavía no ha escrito su nombre.
    const admin = adminSupabase();
    people = await Promise.all(
      ((data ?? []) as { id: string; nombre: string; rol: string }[]).map(
        async (p) => {
          const { data: found } = await admin.auth.admin.getUserById(p.id);
          return { ...p, email: found.user?.email ?? "" };
        },
      ),
    );
    const result = await db
      .from("invitaciones_finca")
      .select("id,email,estado,expira_en")
      .eq("organizacion_id", farmId)
      .eq("estado", "pending");
    pending = result.data ?? [];
  }
  if (error || inviteError)
    return NextResponse.json(
      { error: "Falta actualizar la base de datos o revisar la conexión." },
      { status: 503 },
    );
  return NextResponse.json(
    {
      members,
      invitations,
      people,
      pending,
      email: user.email,
      me: user.id,
      myName: await myName(user.id),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
async function myName(id: string) {
  const { data } = await adminSupabase()
    .from("perfiles")
    .select("nombre")
    .eq("id", id)
    .maybeSingle();
  return (data?.nombre as string | undefined) ?? "";
}
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return NextResponse.json(
      { error: "Vuelve a abrir la aplicación." },
      { status: 403 },
    );
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json(
      { error: "Revisa los datos ingresados." },
      { status: 400 },
    );
  const input = parsed.data;
  const db = await serverSupabase();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: "Inicia sesión para continuar." },
      { status: 401 },
    );
  const fail = (
    message = "No pudimos guardar el cambio. Revisa tus permisos y vuelve a intentarlo.",
  ) => NextResponse.json({ error: message }, { status: 409 });
  if (input.action === "myname") {
    // Cada persona sólo cambia su propio nombre; perfiles no admite escrituras directas.
    const { error: nameError } = await adminSupabase()
      .from("perfiles")
      .upsert({ id: user.id, nombre: input.value });
    if (nameError) return fail("No pudimos guardar tu nombre.");
    return NextResponse.json({ message: "Nombre guardado." });
  }
  let selected: string | undefined;
  if (input.action === "create") {
    const { data, error } = await db.rpc("crear_finca", {
      solicitud: input.id,
      nombre: input.name,
    });
    if (error) {
      console.error("Crear finca", error.code);
      return fail();
    }
    selected = data;
  } else if (input.action === "select") {
    const { data } = await db
      .from("miembros_organizacion")
      .select("organizacion_id")
      .eq("organizacion_id", input.farmId)
      .eq("usuario_id", user.id)
      .eq("activo", true)
      .is("eliminado_en", null)
      .maybeSingle();
    if (!data) return fail("Ya no tienes acceso a esta finca.");
    selected = input.farmId;
  } else if (input.action === "accept") {
    const { data, error } = await db.rpc("aceptar_invitacion", {
      invitacion: input.id,
    });
    if (error)
      return fail(
        "La invitación venció, fue retirada o corresponde a otro correo.",
      );
    selected = data;
  } else if (input.action === "invite") {
    const { data, error } = await db.rpc("preparar_invitacion", {
      org: input.farmId,
      correo: input.email,
    });
    if (error)
      return fail(
        "No pudimos preparar la invitación. Sólo el administrador puede invitar.",
      );
    if (data.member)
      return NextResponse.json({
        message: "Esta persona ya forma parte de la finca.",
      });
    try {
      const redirectTo = `${new URL(request.url).origin}/auth/invite`;
      const result = data.existing
        ? await db.auth.signInWithOtp({
            email: input.email,
            options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
          })
        : await adminSupabase().auth.admin.inviteUserByEmail(input.email, {
            redirectTo,
          });
      if (result.error) {
        console.error("Enviar invitación", result.error.code);
        return fail(
          "La invitación quedó pendiente, pero no pudimos enviar el correo. Puedes reintentar; si ya tiene cuenta también podrá aceptarla al ingresar.",
        );
      }
      return NextResponse.json({
        message:
          "Invitación enviada. La persona debe confirmar con su propio correo.",
      });
    } catch {
      return fail(
        "No pudimos enviar el correo. Revisa la configuración de Supabase.",
      );
    }
  } else {
    const { error } = await db.rpc("administrar_finca", {
      org: input.farmId,
      accion: input.action,
      valor: input.value,
    });
    if (error)
      return fail(
        input.action === "role"
          ? "No pudimos cambiar el rol. La finca necesita al menos un administrador."
          : "No pudimos realizar el cambio. No se puede retirar al último administrador.",
      );
  }
  if (selected)
    (await cookies()).set("yuca-farm", selected, {
      httpOnly: true,
      sameSite: "lax",
      secure: new URL(request.url).protocol === "https:",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  return NextResponse.json({ ok: true, farmId: selected });
}
