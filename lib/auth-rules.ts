import { z } from "zod";

export const emailSchema = z
  .string()
  .trim()
  .email()
  .transform((v) => v.toLowerCase());
export const passwordSchema = z
  .object({
    password: z.string().min(8, "Usa al menos 8 caracteres.").max(128),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Las contraseñas no coinciden.",
    path: ["confirm"],
  });
export function safeDestination(value: string | null) {
  return value &&
    ["/hoy", "/bienvenida", "/auth/invite", "/auth/update-password"].includes(
      value,
    )
    ? value
    : "/hoy";
}
export function selectFarm<T extends { organizacion_id: string }>(
  members: T[],
  selected?: string,
) {
  if (selected)
    return members.find((m) => m.organizacion_id === selected) ?? null;
  return members.length === 1 ? members[0] : null;
}

// D2 (plan de desarrollo): registro público cerrado salvo que se active
// explícitamente. Cerrarlo también en Supabase: Authentication → Sign In / Providers
// → «Allow new users to sign up» desactivado. Las invitaciones siguen funcionando.
export const signupEnabled = () =>
  process.env.NEXT_PUBLIC_SIGNUP_ENABLED === "1";

// Los enlaces de correo (recuperación, invitación) llegan con ?code= o ?token_hash=.
// Se reenvían en el servidor a /auth/callback ANTES de cargar código del navegador:
// el cliente de Supabase en el navegador canjea solo cualquier ?code= que vea
// (detectSessionInUrl está forzado en @supabase/ssr) y gastaría el código de un solo
// uso antes que el servidor, dejando el enlace «inválido».
export function authLinkRedirect(
  params: Record<string, string | string[] | undefined>,
  next: "/auth/update-password" | "/auth/invite",
) {
  const pick = (key: string) => {
    const value = params[key];
    return typeof value === "string" && value ? value : undefined;
  };
  const code = pick("code"),
    hash = pick("token_hash");
  if (!code && !hash) return null;
  const query = new URLSearchParams();
  if (code) query.set("code", code);
  if (hash) {
    query.set("token_hash", hash);
    const type = pick("type");
    if (type) query.set("type", type);
  }
  query.set("next", next);
  return `/auth/callback?${query}`;
}
