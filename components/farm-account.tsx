"use client";
import { useEffect, useRef, useState } from "react";
import { browserSupabase } from "@/lib/supabase/client";
import { clearFieldCache, queued } from "@/lib/field/offline";
type Farm = {
  organizacion_id: string;
  rol: string;
  organizaciones: { nombre: string };
};
type Person = { id: string; nombre: string; rol: string };
// 0007 · nombres visibles de los roles.
const roleNames: Record<string, string> = {
  propietario: "Administrador",
  tecnico: "Técnico · edita planes",
  operador: "Miembro · registra labores",
};
type Data = {
  members: Farm[];
  invitations: { id: string; nombre: string }[];
  people: Person[];
  pending: { id: string; email: string; expira_en: string }[];
  email: string;
};
export function FarmAccount({
  farmId,
  actorId,
  onboarding = false,
}: {
  farmId?: string;
  actorId?: string;
  onboarding?: boolean;
}) {
  const [data, setData] = useState<Data>(),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [creating, setCreating] = useState(false);
  const requestId = useRef<string>("");
  async function load() {
    const r = await fetch(`/api/farms${farmId ? `?farmId=${farmId}` : ""}`, {
      cache: "no-store",
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    setData(d);
    return d as Data;
  }
  async function act(input: Record<string, string>, enter = false) {
    setBusy(true);
    setError("");
    try {
      if (enter && actorId && farmId && (await queued(actorId, farmId)).length)
        throw new Error(
          "Envía los registros pendientes antes de cambiar de finca.",
        );
      const r = await fetch("/api/farms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      if (enter) {
        location.assign("/hoy");
        return;
      }
      setMessage(d.message ?? "Cambio guardado.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos abrir tu finca.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let cancelled = false;
    void load()
      .then((d) => {
        if (
          onboarding &&
          d.members.length === 1 &&
          !d.invitations.length &&
          !new URL(location.href).searchParams.has("elegir") &&
          !cancelled
        )
          void act(
            { action: "select", farmId: d.members[0].organizacion_id },
            true,
          );
      })
      .catch((e) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [farmId]);
  const active = data?.members.find((m) => m.organizacion_id === farmId);
  const admin = active?.rol === "propietario";
  return (
    <section className={onboarding ? "auth-card farm-account" : "farm-account"}>
      <h1>
        {onboarding
          ? "Bienvenido a YucaApp"
          : (active?.organizaciones.nombre ?? "Tu finca")}
      </h1>
      {data && <p className="subtitle">{data.email}</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {onboarding ? (
        <>
          <p>¿Cómo quieres empezar?</p>
          {data?.invitations.map((i) => (
            <div className="notice" key={i.id}>
              <p>Te invitaron a {i.nombre}</p>
              <button
                disabled={busy}
                onClick={() => void act({ action: "accept", id: i.id }, true)}
              >
                Unirme a {i.nombre}
              </button>
            </div>
          ))}
          {data?.members.map((m) => (
            <p key={m.organizacion_id}>
              <button
                disabled={busy}
                onClick={() =>
                  void act(
                    { action: "select", farmId: m.organizacion_id },
                    true,
                  )
                }
              >
                {m.organizaciones.nombre}
              </button>
            </p>
          ))}
          {data?.members.length ? (
            <details className="editor-section">
              <summary>Crear una finca nueva</summary>
              <p className="notice">
                Esto crea una finca aparte y vacía, con sus propios lotes y
                miembros. Para agregar un lote a tu finca, entra a ella y usa
                «Nuevo lote» (solo el administrador).
              </p>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => setCreating(!creating)}
              >
                Sí, crear otra finca
              </button>
            </details>
          ) : (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setCreating(!creating)}
            >
              Crear una finca
            </button>
          )}
          {!data?.invitations.length && (
            <details>
              <summary>Unirme a una finca</summary>
              <p>
                Pide al administrador que invite el correo mostrado arriba.
                Luego vuelve a esta pantalla para aceptar.
              </p>
              <button
                disabled={busy}
                onClick={() => void load().catch((e) => setError(e.message))}
              >
                Buscar invitaciones
              </button>
            </details>
          )}
          {creating && (
            <form
              className="grid"
              action={(f) => {
                requestId.current ||= crypto.randomUUID();
                void act(
                  {
                    action: "create",
                    id: requestId.current,
                    name: String(f.get("name")),
                  },
                  true,
                );
              }}
            >
              <label>
                Nombre de la finca
                <input name="name" required minLength={2} maxLength={100} />
              </label>
              <button disabled={busy}>Crear finca</button>
            </form>
          )}
        </>
      ) : (
        <>
          <h2>Miembros · {data?.people.length ?? 0} personas</h2>
          {data?.people.map((p) => (
            <div className="row-between" key={p.id}>
              <p>
                {p.nombre}
                <br />
                <small>{roleNames[p.rol] ?? "Miembro"}</small>
              </p>
              {admin && (
                <label className="sr-only" htmlFor={`rol-${p.id}`}>
                  Rol de {p.nombre}
                </label>
              )}
              {admin && (
                <select
                  id={`rol-${p.id}`}
                  value={p.rol}
                  disabled={busy}
                  onChange={(e) =>
                    void act({
                      action: "role",
                      farmId: farmId!,
                      value: `${p.id}:${e.target.value}`,
                    })
                  }
                >
                  <option value="propietario">Administrador</option>
                  <option value="tecnico">Técnico</option>
                  <option value="operador">Miembro</option>
                </select>
              )}
              {admin && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        `¿Retirar el acceso de ${p.nombre}? Sus registros se conservan.`,
                      )
                    )
                      void act({
                        action: "remove",
                        farmId: farmId!,
                        value: p.id,
                      });
                  }}
                >
                  Retirar acceso
                </button>
              )}
            </div>
          ))}
          {admin && (
            <>
              <form
                className="grid"
                action={(f) =>
                  void act({
                    action: "invite",
                    farmId: farmId!,
                    email: String(f.get("email")),
                  })
                }
              >
                <label>
                  Agregar persona · correo electrónico
                  <input name="email" type="email" required />
                </label>
                <button disabled={busy}>Enviar invitación</button>
              </form>
              {data?.pending.map((i) => (
                <div key={i.id}>
                  <p>{i.email} · Invitación pendiente</p>
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() =>
                      void act({
                        action: "cancel",
                        farmId: farmId!,
                        value: i.id,
                      })
                    }
                  >
                    Cancelar invitación
                  </button>
                </div>
              ))}
              <details>
                <summary>Cambiar nombre de la finca</summary>
                <form
                  className="grid"
                  action={(f) =>
                    void act({
                      action: "rename",
                      farmId: farmId!,
                      value: String(f.get("name")),
                    })
                  }
                >
                  <label>
                    Nombre
                    <input
                      name="name"
                      defaultValue={active?.organizaciones.nombre}
                      required
                      minLength={2}
                      maxLength={100}
                    />
                  </label>
                  <button disabled={busy}>Guardar nombre</button>
                </form>
              </details>
            </>
          )}
          <p>
            <a
              href="/bienvenida?elegir=1"
              onClick={async (e) => {
                e.preventDefault();
                if (
                  actorId &&
                  farmId &&
                  (await queued(actorId, farmId)).length
                ) {
                  setError(
                    "Envía los registros pendientes antes de cambiar de finca.",
                  );
                  return;
                }
                location.assign("/bienvenida?elegir=1");
              }}
            >
              Mis fincas e invitaciones
            </a>
          </p>
        </>
      )}
      <button
        className="text-button"
        disabled={busy}
        onClick={async () => {
          if (actorId && farmId && (await queued(actorId, farmId)).length) {
            setError("Envía los registros pendientes antes de salir.");
            return;
          }
          await browserSupabase().auth.signOut();
          await clearFieldCache();
          location.assign("/acceso");
        }}
      >
        Cerrar sesión
      </button>
    </section>
  );
}
