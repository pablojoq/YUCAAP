import { cookies } from "next/headers";
import { serverSupabase } from "@/lib/supabase/server";
import { passwordSchema } from "@/lib/auth-rules";
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return Response.json(
      { error: "Vuelve a abrir la aplicación." },
      { status: 403 },
    );
  const input = passwordSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!input.success)
    return Response.json(
      { error: input.error.issues[0].message },
      { status: 400 },
    );
  const db = await serverSupabase(),
    {
      data: { user },
    } = await db.auth.getUser(),
    store = await cookies();
  if (!user || store.get("yuca-password-flow")?.value !== user.id)
    return Response.json(
      { error: "El enlace venció. Solicita uno nuevo." },
      { status: 401 },
    );
  const { error } = await db.auth.updateUser({ password: input.data.password });
  if (error)
    return Response.json(
      {
        error:
          "No pudimos cambiar la contraseña. Usa una diferente y revisa los requisitos de seguridad de tu cuenta.",
      },
      { status: 400 },
    );
  store.delete("yuca-password-flow");
  return Response.json({ ok: true });
}
