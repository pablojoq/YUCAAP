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
