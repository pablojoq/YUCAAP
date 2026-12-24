"use client";

import { useState } from "react";
import { browserSupabase } from "@/lib/supabase/client";
import Link from "next/link";
import { clearFieldCache } from "@/lib/field/offline";
import { signupEnabled } from "@/lib/auth-rules";

export function LoginForm() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(formData: FormData) {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      setMessage(
        "Modo demostración activo: usa la navegación para revisar el piloto.",
      );
      return;
    }
    const supabase = browserSupabase();
    setBusy(true);
    setMessage("");
    await clearFieldCache(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(formData.get("email")),
      password: String(formData.get("password")),
    });
    if (error) {
      setMessage(
        "No pudimos ingresar. Revisa el correo, la contraseña y tu conexión.",
      );
      setBusy(false);
    } else window.location.assign("/bienvenida");
  }
  return (
    <form onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget));}} className="grid" style={{ marginTop: "1.5rem" }}>
      <label>
        Correo
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Contraseña
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? "Ingresando…" : "Ingresar"}
      </button>
      <Link href="/auth/recuperar">¿Olvidaste tu contraseña?</Link>
      {signupEnabled() ? (
        <p>
          ¿No tienes cuenta? <Link href="/auth/registro">Crear cuenta</Link>
        </p>
      ) : (
        <p>¿No tienes cuenta? Pide una invitación al administrador de tu finca.</p>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
    </form>
  );
}
