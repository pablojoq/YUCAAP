"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { browserSupabase } from "@/lib/supabase/client";
import { emailSchema, passwordSchema } from "@/lib/auth-rules";
import { clearFieldCache } from "@/lib/field/offline";
export function AuthForm({
  mode,
}: {
  mode: "signup" | "forgot" | "password" | "invite";
}) {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(mode !== "password" && mode !== "invite"),
    [success, setSuccess] = useState(false);
  useEffect(() => {
    if (mode !== "password" && mode !== "invite") return;
    // Antes de crear el cliente de Supabase: si la dirección trae un código de un
    // solo uso, lo canjea el servidor. El cliente del navegador lo gastaría solo.
    const linkUrl = new URL(location.href);
    if (linkUrl.searchParams.has("code") || linkUrl.searchParams.has("token_hash")) {
      linkUrl.searchParams.set(
        "next",
        mode === "invite" ? "/auth/invite" : "/auth/update-password",
      );
      location.replace(`/auth/callback${linkUrl.search}`);
      return;
    }
    const db = browserSupabase();
    let alive = true;
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && alive && session) {
        sessionStorage.setItem(
          "yuca-password-user",
          JSON.stringify({ id: session.user.id, until: Date.now() + 900000 }),
        );
        setReady(true);
      }
    });
    void (async () => {
      const url = new URL(location.href);
      const hash = new URLSearchParams(location.hash.slice(1));
      if (hash.has("access_token") && hash.has("refresh_token")) {
        const { error } = await db.auth.setSession({
          access_token: hash.get("access_token")!,
          refresh_token: hash.get("refresh_token")!,
        });
        history.replaceState(null, "", location.pathname);
        if (!error) {
          const {
            data: { user },
          } = await db.auth.getUser();
          if (user) {
            await clearFieldCache(true);
            sessionStorage.setItem(
              "yuca-password-user",
              JSON.stringify({ id: user.id, until: Date.now() + 900000 }),
            );
            if (alive) setReady(true);
            return;
          }
        }
      }
      const response = await fetch("/api/auth/password/status", {
        cache: "no-store",
      });
      const {
        data: { user },
      } = await db.auth.getUser();
      if (alive) {
        const marker = JSON.parse(
          sessionStorage.getItem("yuca-password-user") ?? "null",
        );
        const permitted =
          !url.searchParams.has("invalid") &&
          !!user &&
          (response.ok ||
            (marker?.id === user.id && marker?.until > Date.now()));
        setReady(permitted);
        if (!permitted)
          setMessage(
            "Este enlace ya no sirve: se usó, venció o pediste uno más nuevo (sólo funciona el último correo). Solicita uno nuevo. Si te invitaron y ya tienes cuenta, puedes iniciar sesión para aceptar.",
          );
      }
    })().catch(() =>
      setMessage("No pudimos verificar el enlace. Revisa tu conexión."),
    );
    return () => {
      alive = false;
      subscription.unsubscribe();
    };
  }, [mode]);
  async function submit(form: FormData) {
    setBusy(true);
    setMessage("");
    try {
      const db = browserSupabase();
      const email =
        mode === "signup" || mode === "forgot"
          ? emailSchema.parse(form.get("email"))
          : "";
      if (mode === "forgot") {
        const { error } = await db.auth.resetPasswordForEmail(email, {
          redirectTo: `${location.origin}/auth/update-password`,
        });
        if (error)
          throw new Error(
            error.status === 429 || error.code === "over_email_send_rate_limit"
              ? "Ya enviamos varios correos seguidos. Espera unos minutos antes de pedir otro."
              : "No pudimos enviar el correo. Revisa la dirección e inténtalo de nuevo.",
          );
        setMessage(
          "Si el correo está registrado, recibirás un enlace para crear una contraseña nueva.",
        );
        setSuccess(true);
      } else {
        const values = passwordSchema.parse({
          password: form.get("password"),
          confirm: form.get("confirm"),
        });
        if (mode === "signup") {
          await clearFieldCache(true);
          const { data, error } = await db.auth.signUp({
            email,
            password: values.password,
            options: {
              data: { display_name: String(form.get("name")) },
              emailRedirectTo: `${location.origin}/auth/callback?next=/bienvenida`,
            },
          });
          if (error)
            throw new Error(
              "No pudimos crear la cuenta. Revisa los datos o intenta iniciar sesión si ya tienes cuenta.",
            );
          if (data.session) location.assign("/bienvenida");
          else {
            setMessage(
              "Revisa tu correo para confirmar tu cuenta. Si ya tenías cuenta, inicia sesión o recupera tu contraseña.",
            );
            setSuccess(true);
          }
        } else {
          const status = await fetch("/api/auth/password/status", {
            cache: "no-store",
          });
          if (status.ok) {
            const res = await fetch("/api/auth/password", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(values),
            });
            if (!res.ok) throw new Error((await res.json()).error);
          } else {
            const {
              data: { user },
            } = await db.auth.getUser();
            const marker = JSON.parse(
              sessionStorage.getItem("yuca-password-user") ?? "null",
            );
            if (!user || marker?.id !== user.id || marker?.until <= Date.now())
              throw new Error("El enlace venció. Solicita uno nuevo.");
            const { error } = await db.auth.updateUser({
              password: values.password,
            });
            if (error)
              throw new Error(
                "Usa una contraseña diferente que cumpla la política de tu cuenta.",
              );
          }
          sessionStorage.removeItem("yuca-password-user");
          setMessage("✓ Contraseña actualizada");
          setSuccess(true);
        }
      }
    } catch (error) {
      const e = error as { issues?: { message: string }[]; message?: string };
      setMessage(
        e.issues?.[0]?.message ??
          e.message ??
          "No pudimos completar la solicitud.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <div className="auth-card">
        <Link className="brand" href="/acceso">
          YucaApp
        </Link>
        <h1>
          {mode === "signup"
            ? "Crear cuenta"
            : mode === "forgot"
              ? "Recuperar contraseña"
              : mode === "invite"
                ? "Completar tu cuenta"
                : "Crear nueva contraseña"}
        </h1>
        {!success && ready && (
          <form className="grid" onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget));}}>
            {mode === "signup" && (
              <label>
                Nombre
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                />
              </label>
            )}
            {(mode === "signup" || mode === "forgot") && (
              <label>
                Correo electrónico
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                />
              </label>
            )}
            {mode !== "forgot" && (
              <>
                <label>
                  Nueva contraseña
                  <input
                    name="password"
                aria-label="Nueva contraseña"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                  />
                  <small>Al menos 8 caracteres.</small>
                </label>
                <label>
                  Confirmar contraseña
                  <input
                    name="confirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                  />
                </label>
              </>
            )}
            <button disabled={busy}>
              {busy
                ? "Un momento…"
                : mode === "signup"
                  ? "Crear cuenta"
                  : mode === "forgot"
                    ? "Enviar enlace"
                    : "Guardar contraseña"}
            </button>
          </form>
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {success && (mode === "password" || mode === "invite") ? (
          <a className="button" href="/bienvenida">
            Continuar a mi finca
          </a>
        ) : (
          <Link href="/acceso">Volver a iniciar sesión</Link>
        )}
        {(mode === "password" || mode === "invite") && !ready && (
          <p>
            <Link href="/auth/recuperar">Solicitar un enlace nuevo</Link>
          </p>
        )}
        {mode === "invite" && (
          <p>
            <a href="/bienvenida">
              Ya tengo contraseña · continuar con mi invitación
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
