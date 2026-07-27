"use client";

import { useState } from "react";
import { browserSupabase } from "@/lib/supabase/client";

export function LoginForm() {
  const [message, setMessage] = useState("");
  async function submit(formData: FormData) {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      setMessage("Modo demostración activo: usa la navegación para revisar el piloto.");
      return;
    }
    const supabase = browserSupabase();
    const { error } = await supabase.auth.signInWithPassword({
      email: String(formData.get("email")),
      password: String(formData.get("password")),
    });
    if (error) setMessage(error.message);
    else window.location.assign("/hoy");
  }
  return (
    <form action={submit} className="grid" style={{ marginTop: "1.5rem" }}>
      <label>Correo<input name="email" type="email" autoComplete="email" required /></label>
      <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>
      <button type="submit">Ingresar</button>
      {message && <div className="notice" role="status">{message}</div>}
    </form>
  );
}
