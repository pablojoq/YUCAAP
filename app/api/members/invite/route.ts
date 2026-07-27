import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { serverSupabase } from "@/lib/supabase/server";

const schema = z.object({
  organizationId: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(["propietario", "operador"]).default("operador"),
});

export async function POST(request: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "Integración no configurada." }, { status: 503 });
  }
  const input = schema.safeParse(await request.json());
  if (!input.success) return NextResponse.json({ error: input.error.flatten() }, { status: 400 });

  const sessionClient = await serverSupabase();
  const { data: auth } = await sessionClient.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  const { data: membership } = await sessionClient
    .from("miembros_organizacion")
    .select("id")
    .eq("organizacion_id", input.data.organizationId)
    .eq("usuario_id", auth.user.id)
    .eq("rol", "propietario")
    .eq("activo", true)
    .maybeSingle();
  if (!membership) return NextResponse.json({ error: "Solo el propietario puede invitar." }, { status: 403 });

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
  const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(input.data.email, {
    redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/hoy`,
  });
  if (error || !invited.user) return NextResponse.json({ error: error?.message ?? "No se pudo invitar." }, { status: 409 });
  const { error: memberError } = await admin.from("miembros_organizacion").upsert({
    organizacion_id: input.data.organizationId,
    usuario_id: invited.user.id,
    rol: input.data.role,
    activo: true,
    invitado_por: auth.user.id,
  }, { onConflict: "organizacion_id,usuario_id" });
  if (memberError) return NextResponse.json({ error: memberError.message }, { status: 409 });
  return NextResponse.json({ invited: true }, { status: 201 });
}
