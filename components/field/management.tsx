"use client";
// 0006 · Gestión de lotes y planes, correcciones de registros y panel de adopción.
// Nada se borra: archivar y anular guardan motivo y se pueden revisar después.
import { useState, type ReactNode } from "react";
import {
  adoptionMetrics,
  canAnnul,
  newerPlanFor,
  planSync,
  todayISO,
  type Execution,
  type Lot,
  type LotActivity,
  type Plan,
  type Workspace,
} from "@/lib/field/domain";
import type { Mutate } from "./editors";
import { Sheet } from "./sheet";
import { Icon } from "./icon";

const errorText = (e: unknown, fallback: string) =>
  e instanceof Error ? e.message : fallback;

// Formulario breve con motivo obligatorio para acciones que cambian historia.
export function ReasonAction({
  label,
  confirmLabel,
  help,
  danger = false,
  onConfirm,
}: {
  label: ReactNode;
  confirmLabel: string;
  help: string;
  danger?: boolean;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!open)
    return (
      <button
        type="button"
        className={`text-button${danger ? " danger" : ""}`}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
    );
  return (
    <div className="field-form inline-form surface">
      <p className="small-text">{help}</p>
      <label>
        Motivo
        <input
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Motivo breve"
        />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setReason("");
            setError("");
          }}
        >
          Cancelar
        </button>
        <button
          type="button"
          className={danger ? "button secondary danger" : "button"}
          disabled={busy || reason.trim().length < 2}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await onConfirm(reason.trim());
              setOpen(false);
              setReason("");
            } catch (e) {
              setError(errorText(e, "No pudimos guardar el cambio."));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Guardando…" : confirmLabel}
        </button>
      </div>
    </div>
  );
}

// ¿Quién hizo la labor? Por defecto, quien registra. Sirve para medir si el
// registro es directo o lo hizo otra persona en su nombre.
export type Who = { responsibleId?: string | null; reportedBy?: string };
export function WhoPicker({
  workspace,
  value,
  onChange,
}: {
  workspace: Workspace;
  value: Who;
  onChange: (w: Who) => void;
}) {
  const others = workspace.members.filter((m) => m.id !== workspace.actorId);
  const selected =
    value.responsibleId === undefined
      ? "me"
      : value.responsibleId === null
        ? "other"
        : value.responsibleId;
  return (
    <div className="field-form who-picker">
      <label>
        ¿Quién hizo la labor?
        <select
          value={selected}
          onChange={(e) => {
            const v = e.target.value;
            onChange(
              v === "me"
                ? {}
                : v === "other"
                  ? { responsibleId: null, reportedBy: value.reportedBy ?? "" }
                  : { responsibleId: v },
            );
          }}
        >
          <option value="me">Yo</option>
          {others.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
          <option value="other">Otra persona (sin cuenta)</option>
        </select>
      </label>
      {selected === "other" && (
        <label>
          Nombre
          <input
            value={value.reportedBy ?? ""}
            maxLength={120}
            placeholder="Ej.: Juan, peón"
            onChange={(e) =>
              onChange({ responsibleId: null, reportedBy: e.target.value })
            }
          />
        </label>
      )}
    </div>
  );
}

export function whoLabel(workspace: Workspace, e: Execution) {
  if (e.responsibleId === null && e.reportedBy) return e.reportedBy;
  const person = workspace.members.find(
    (m) => m.id === (e.responsibleId ?? e.registeredBy),
  );
  if (!person) return null;
  return person.id === workspace.actorId ? "Tú" : person.name;
}

export function AnnulExecution({
  workspace,
  lot,
  activity,
  execution,
  mutate,
  onDone,
}: {
  workspace: Workspace;
  lot: Lot;
  activity: LotActivity;
  execution: Execution;
  mutate: Mutate;
  onDone: () => void;
}) {
  if (!canAnnul(workspace, execution)) return null;
  return (
    <ReasonAction
      danger
      label={
        <>
          <Icon name="trash" />
          Anular este registro
        </>
      }
      confirmLabel="Anular registro"
      help={
        workspace.owner
          ? "El registro queda guardado como anulado, con tu motivo, y deja de contar en el avance y en las métricas."
          : "Puedes anular tus registros durante 24 horas. Queda guardado como anulado, con tu motivo."
      }
      onConfirm={async (reason) => {
        await mutate({
          type: "annul",
          clientId: crypto.randomUUID(),
          lotId: lot.id,
          activityId: activity.id,
          executionId: execution.id,
          reason,
        });
        onDone();
      }}
    />
  );
}

// Correcciones del administrador sobre una actividad del lote.
export function ActivityAdmin({
  workspace,
  lot,
  activity,
  mutate,
  notify,
  onDone,
}: {
  workspace: Workspace;
  lot: Lot;
  activity: LotActivity;
  mutate: Mutate;
  notify: (s: string) => void;
  onDone: () => void;
}) {
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState(activity.date);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!workspace.planner) return null;
  const id = () => crypto.randomUUID();
  if (activity.decision !== "ninguna")
    return (
      <button
        type="button"
        className="text-button"
        onClick={async () => {
          try {
            await mutate({ type: "undoDecision", clientId: id(), lotId: lot.id, activityId: activity.id });
            notify("Decisión revertida");
            onDone();
          } catch (e) {
            setError(errorText(e, "No pudimos revertir."));
          }
        }}
      >
        Revertir «no requerida»
        {error && <span className="form-error"> {error}</span>}
      </button>
    );
  if (activity.extra)
    return (
      <ReasonAction
        danger
        label={
          <>
            <Icon name="trash" />
            Quitar actividad adicional
          </>
        }
        confirmLabel="Quitar del lote"
        help="La actividad y sus registros quedan guardados como anulados, con tu motivo."
        onConfirm={async (r) => {
          await mutate({ type: "removeExtra", clientId: id(), lotId: lot.id, activityId: activity.id, reason: r });
          notify("Actividad quitada del lote");
          onDone();
        }}
      />
    );
  if (activity.executions.length) return null;
  if (!moving)
    return (
      <button type="button" className="text-button" onClick={() => setMoving(true)}>
        <Icon name="today" />
        Mover esta actividad a otra fecha
      </button>
    );
  return (
    <div className="field-form inline-form surface">
      <p className="small-text">
        Se mueve sólo esta actividad. La fecha original del plan se conserva y el cambio queda anotado.
      </p>
      <label>
        Nueva fecha
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label>
        Motivo
        <input value={reason} maxLength={300} placeholder="Ej.: lluvia" onChange={(e) => setReason(e.target.value)} />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="text-button" disabled={busy} onClick={() => setMoving(false)}>
          Cancelar
        </button>
        <button
          type="button"
          disabled={busy || !date || date === activity.date || reason.trim().length < 2}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              await mutate({
                type: "reschedule",
                clientId: id(),
                lotId: lot.id,
                activityId: activity.id,
                date,
                expectedDate: activity.date,
                reason: reason.trim(),
              });
              notify("Actividad reprogramada");
              onDone();
            } catch (e) {
              setError(errorText(e, "No pudimos mover la actividad."));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Guardando…" : "Mover fecha"}
        </button>
      </div>
    </div>
  );
}

export function LotAdmin({
  workspace,
  lot,
  mutate,
  notify,
  onArchived,
}: {
  workspace: Workspace;
  lot: Lot;
  mutate: Mutate;
  notify: (s: string) => void;
  onArchived: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(lot.name);
  const [variety, setVariety] = useState(lot.variety);
  const [area, setArea] = useState(String(lot.areaHa));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!workspace.owner) return null;
  const areaHa = Number(area.replace(",", "."));
  return (
    <section className="lot-admin">
      <div className="row-wrap">
        <button type="button" className="text-button" onClick={() => setEditing(true)}>
          <Icon name="edit" />
          Editar datos del lote
        </button>
        <ReasonAction
          danger
          label={
            <>
              <Icon name="trash" />
              Archivar lote
            </>
          }
          confirmLabel="Archivar lote"
          help="El lote desaparece de Hoy y de Finca, pero su historial se conserva. Puedes restaurarlo desde Finca → Lotes archivados."
          onConfirm={async (reason) => {
            await mutate({ type: "archiveLot", clientId: crypto.randomUUID(), lotId: lot.id, reason });
            notify("Lote archivado");
            onArchived();
          }}
        />
      </div>
      {editing && (
        <Sheet title="Editar lote" onClose={() => setEditing(false)}>
          <form
            className="field-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await mutate({
                  type: "editLot",
                  clientId: crypto.randomUUID(),
                  lotId: lot.id,
                  name: name.trim(),
                  variety: variety.trim(),
                  areaHa,
                });
                notify("Lote actualizado");
                setEditing(false);
              } catch (err) {
                setError(errorText(err, "No pudimos guardar el lote."));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Nombre
              <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Variedad
              <input value={variety} maxLength={80} onChange={(e) => setVariety(e.target.value)} />
            </label>
            <label>
              Área (hectáreas)
              <input inputMode="decimal" value={area} onChange={(e) => setArea(e.target.value)} />
            </label>
            <p className="small-text">
              Las cantidades de producto de las labores pendientes se calculan con el área nueva. Lo ya registrado no cambia.
            </p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button type="button" className="text-button" onClick={() => setEditing(false)}>
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || name.trim().length < 2 || !variety.trim() || !(areaHa > 0 && areaHa <= 1000)}
              >
                {busy ? "Guardando…" : "Guardar cambios"}
              </button>
            </div>
          </form>
        </Sheet>
      )}
    </section>
  );
}

export function PlanAdmin({
  workspace,
  plan,
  mutate,
  notify,
  onArchived,
}: {
  workspace: Workspace;
  plan: Plan;
  mutate: Mutate;
  notify: (s: string) => void;
  onArchived: () => void;
}) {
  if (!workspace.owner) return null;
  const inUse = workspace.lots.filter((l) => l.planId && workspace.plans.some((p) => p.id === l.planId && p.familyId === plan.familyId)).length;
  return (
    <section className="lot-admin">
      <ReasonAction
        danger
        label={
          <>
            <Icon name="trash" />
            Archivar plan (todas sus versiones)
          </>
        }
        confirmLabel="Archivar plan"
        help={`El plan deja de aparecer en Planes y no se puede usar para lotes nuevos.${inUse ? ` Los ${inUse} lote(s) que lo usan no cambian: tienen su propia copia.` : ""} Puedes restaurarlo desde Planes → Planes archivados.`}
        onConfirm={async (reason) => {
          await mutate({ type: "archivePlan", clientId: crypto.randomUUID(), familyId: plan.familyId, reason });
          notify("Plan archivado");
          onArchived();
        }}
      />
    </section>
  );
}

export function ArchivedList({
  title,
  items,
  workspace,
  onRestore,
  notify,
}: {
  title: string;
  items: { key: string; name: string; reason: string }[];
  workspace: Workspace;
  onRestore: (key: string) => Promise<void>;
  notify: (s: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (!workspace.owner || !items.length) return null;
  return (
    <section className="archived-list">
      <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title} ({items.length})
      </button>
      {open && (
        <ul>
          {items.map((item) => (
            <li key={item.key} className="row-between">
              <span>
                <strong>{item.name}</strong>
                {item.reason && <span className="small-text"> · {item.reason}</span>}
              </span>
              <button
                type="button"
                className="button secondary"
                disabled={busy !== null}
                onClick={async () => {
                  setBusy(item.key);
                  setError("");
                  try {
                    await onRestore(item.key);
                    notify("Restaurado");
                  } catch (e) {
                    setError(errorText(e, "No pudimos restaurar."));
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {busy === item.key ? "Restaurando…" : "Restaurar"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

// Panel del piloto: responde «¿Andrey registra el mismo día, solo?».
export function AdoptionPanel({ workspace }: { workspace: Workspace }) {
  if (!workspace.planner || workspace.demo) return null;
  const m = adoptionMetrics(workspace);
  const rows: { label: string; value: string; goal: string; ok: boolean | null; pct: number | null }[] = [
    {
      label: "Registros directos",
      value: m.directPct == null ? "Sin datos" : `${m.directPct}%`,
      goal: "meta 70%",
      ok: m.directPct == null ? null : m.directPct >= 70,
      pct: m.directPct,
    },
    {
      label: "Registrados a tiempo (máx. 1 día)",
      value: m.onTimePct == null ? "Sin datos" : `${m.onTimePct}%`,
      goal: "meta 80%",
      ok: m.onTimePct == null ? null : m.onTimePct >= 80,
      pct: m.onTimePct,
    },
    {
      label: "Tiempo típico de registro",
      value: m.medianSec == null ? "Sin datos" : `${m.medianSec} s`,
      goal: "meta 90 s o menos",
      ok: m.medianSec == null ? null : m.medianSec <= 90,
      pct: m.medianSec == null ? null : Math.min(100, Math.round((m.medianSec / 180) * 100)),
    },
  ];
  return (
    <section className="adoption-panel surface" aria-labelledby="adoption-title">
      <div className="row-between">
        <h2 id="adoption-title">Adopción · últimos 30 días</h2>
        <span className="small-text">{m.total} registros</span>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.label}>
            <div className="row-between">
              <span>{r.label}</span>
              <strong className={r.ok === false ? "danger" : undefined}>{r.value}</strong>
            </div>
            <div className="adoption-bar" aria-hidden="true">
              <span style={{ width: `${r.pct ?? 0}%` }} className={r.ok === false ? "warn" : undefined} />
            </div>
            <span className="small-text">{r.goal}</span>
          </li>
        ))}
      </ul>
      {m.notRecorded > 0 && (
        <p className="notice">
          {m.notRecorded} labor(es) llevan más de 14 días vencidas sin registrar.
        </p>
      )}
      {m.measured < m.total && (
        <p className="small-text">
          El tiempo se mide desde esta versión; {m.total - m.measured} registro(s) anteriores no lo tienen.
        </p>
      )}
    </section>
  );
}

// 0011 · Aviso en el lote cuando su plan tiene una versión más reciente.
export function PlanUpdate({
  workspace,
  lot,
  mutate,
  notify,
}: {
  workspace: Workspace;
  lot: Lot;
  mutate: Mutate;
  notify: (s: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const newer = workspace.owner ? newerPlanFor(lot, workspace.plans) : undefined;
  if (!newer) return null;
  const { kept, removed, added } = planSync(lot, newer);
  const today = todayISO();
  const late = added.filter((a) => a.endDate < today).length;
  return (
    <section className="plan-update surface">
      <p>
        <Icon name="plan" />
        <span>
          El plan tiene una versión nueva: <strong>{newer.name} · v{newer.version}</strong>
        </span>
      </p>
      <button type="button" className="button secondary" onClick={() => setOpen(true)}>
        Actualizar lote al plan nuevo
      </button>
      {open && (
        <Sheet title="Actualizar lote al plan nuevo" onClose={() => setOpen(false)}>
          <p className="sync-lead">
            {`${lot.name} pasará de «${lot.planName} · v${lot.planVersion}» a «${newer.name} · v${newer.version}».`}
          </p>
          <ul className="sync-summary">
            <li>
              <Icon name="check" />
              <span>
                <strong>Se conservan {kept.length}</strong> labores con registro, decisión o adicionales.
              </span>
            </li>
            <li>
              <Icon name="trash" />
              <span>
                <strong>Se quitan {removed.length}</strong> labores pendientes del plan anterior.
              </span>
            </li>
            <li>
              <Icon name="plus" />
              <span>
                <strong>Se agregan {added.length}</strong> labores del plan nuevo
                {late > 0 && (
                  <>
                    ; {late} ya pasaron su fecha y aparecerán como atrasadas para que las registres o marques
                    «no requerida»
                  </>
                )}
                .
              </span>
            </li>
          </ul>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button type="button" className="button secondary" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await mutate({ type: "syncLotPlan", clientId: crypto.randomUUID(), lotId: lot.id, planId: newer.id });
                  notify("Lote actualizado al plan nuevo");
                  setOpen(false);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "No pudimos actualizar el lote.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Actualizando…" : "Actualizar lote"}
            </button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
