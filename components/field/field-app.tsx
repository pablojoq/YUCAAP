"use client";
import Link, { useFieldPath } from "./link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { addDays, daysBetween } from "@/lib/domain/schedule";
import { PlanBoard } from "./plan-board";
import { describeTiming, planConfig } from "@/lib/field/timing";
import {
  ActivityAdmin,
  AdoptionPanel,
  AnnulExecution,
  ArchivedList,
  LotAdmin,
  PlanUpdate,
  PlanAdmin,
  WhoPicker,
  whoLabel,
  type Who,
} from "./management";
import {
  activitySchema,
  applyCommand,
  clonePlan,
  commandSchema,
  dateDifference,
  canAnnul,
  fieldState,
  isSpray,
  latestExecution,
  methodNames,
  phaseNames,
  phases,
  plantingImpact,
  plannedQuantity,
  sortedActivities,
  todayISO,
  type Command,
  type Execution,
  type Lot,
  type LotActivity,
  type Plan,
  type PlanActivity,
  type Workspace,
  type Product,
} from "@/lib/field/domain";
import {
  cacheWorkspace,
  clearFieldCache,
  dequeue,
  enqueue,
  queued,
  readCached,
} from "@/lib/field/offline";
import { browserSupabase } from "@/lib/supabase/client";
import { FarmAccount } from "@/components/farm-account";
import { DecimalInput, decimalField, parseDecimal } from "./decimal-input";
import { CatalogCard } from "./catalog";
import { Icon, activityIcon } from "./icon";
import { Sheet } from "./sheet";
import {
  ActivityEditor,
  DoseCalculator,
  ProductForm,
  ProductPicker,
  type Mutate,
} from "./editors";

const shortDate = (date: string) =>
  new Intl.DateTimeFormat("es-CR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
const longDate = (date: string) =>
  new Intl.DateTimeFormat("es-CR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
const newestPlans = (plans: Plan[]) =>
  plans.filter(
    (p) =>
      !plans.some(
        (other) => other.familyId === p.familyId && other.version > p.version,
      ),
  );
const emptyActivity = (): PlanActivity =>
  activitySchema.parse({
    id: crypto.randomUUID(),
    name: "Actividad nueva",
    phase: "vegetativo",
    day: 0,
  });
const stateLabels: Record<string, string> = {
  realizada: "Realizada",
  no_requerida: "No requerida",
  parcial: "Parcial",
  hoy: "Para hoy",
  proxima: "Próxima",
  pendiente: "Pendiente",
  atrasada: "Atrasada",
};
const stateIcons: Record<string, string> = {
  realizada: "check",
  no_requerida: "close",
  parcial: "clock",
  hoy: "today",
  proxima: "clock",
  pendiente: "clock",
  atrasada: "alert",
};
function Header({
  title,
  eyebrow,
  children,
  back,
}: {
  title: string;
  eyebrow?: string;
  children?: ReactNode;
  back?: string;
}) {
  return (
    <header className="page-heading">
      {back && (
        <Link className="back-link" href={back}>
          <Icon name="back" />
          Regresar
        </Link>
      )}
      <div className="row-between heading-row">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
        </div>
        {children}
      </div>
    </header>
  );
}
function Empty({
  icon = "leaf",
  title,
  children,
}: {
  icon?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="field-empty">
      <span className="empty-symbol">
        <Icon name={icon} />
      </span>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
function Status({ activity }: { activity: LotActivity }) {
  const s = fieldState(activity);
  return (
    <span className={`activity-status state-${s}`}>
      <Icon name={stateIcons[s]} />
      {stateLabels[s]}
    </span>
  );
}

export function FieldApp({
  initial,
  offline = false,
}: {
  initial?: Workspace;
  offline?: boolean;
}) {
  const router = useRouter();
  const path = useFieldPath();
  const [state, setState] = useState(initial);
  const [ready, setReady] = useState(false);
  const current = useRef(initial);
  const flushing = useRef(false);
  const writeVersion = useRef(0);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [selected, setSelected] = useState<{
    lotId: string;
    activityId: string;
  } | null>(null);
  function update(next: Workspace) {
    current.current = next;
    setState(next);
    try {
      cacheWorkspace(next);
    } catch {
      setProblem("El dispositivo no permite guardar una copia sin conexión.");
    }
  }
  useEffect(() => {
    const cached = readCached(initial?.actorId, initial?.organizationId);
    if ((offline || initial?.demo) && cached) update(cached);
    else if (initial) update(initial);
    setOnline(navigator.onLine);
    setReady(true);
    let disposed = false;
    async function sync() {
      setOnline(navigator.onLine);
      const workspace = current.current;
      if (!workspace || workspace.demo || flushing.current) return;
      flushing.current = true;
      try {
        const items = await queued(workspace.actorId, workspace.organizationId);
        const version = writeVersion.current;
        let optimistic = current.current!;
        for (const item of items) {
          try {
            optimistic = applyCommand(optimistic, item.command);
          } catch {
            /* Un conflicto visible permanece en cola para revisión. */
          }
        }
        if (items.length && !disposed) update(optimistic);
        if (!disposed) setPending(items.length);
        if (!navigator.onLine) return;
        for (const item of items) {
          const response = await fetch("/api/field", {
            method: "POST",
            headers: { "content-type": "application/json", "x-yuca-farm": workspace.organizationId },
            body: JSON.stringify(item.command),
          });
          if (!response.ok) {
            const result = await response.json().catch(() => ({}));
            if (!disposed)
              setProblem(
                result.error ??
                  "Hay un registro pendiente. Vuelve a iniciar sesión para enviarlo.",
              );
            return;
          }
          await dequeue(item.clientId);
        }
        const response = await fetch("/api/field", { cache: "no-store" });
        if (response.ok) {
          const next = await response.json();
          if (!disposed && version === writeVersion.current) {
            update(next);
            setPending(0);
            setProblem("");
          }
        }
      } catch {
        if (!disposed) setOnline(navigator.onLine);
      } finally {
        flushing.current = false;
      }
    }
    void sync();
    window.addEventListener("online", sync);
    const off = () => setOnline(false);
    window.addEventListener("offline", off);
    return () => {
      disposed = true;
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", off);
    };
    // El estado de sesión inicial se fija al abrir la aplicación.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4500);
    return () => clearTimeout(timer);
  }, [message]);
  const mutate: Mutate = async (raw) => {
    const command = commandSchema.parse(raw);
    // 0010 · la ficha SFE elegida no viaja al servidor (sólo su id), pero se conserva
    // en pantalla hasta la siguiente carga.
    const rawProduct = (raw as { product?: Product }).product;
    if (command.type === "product" && rawProduct?.catalog)
      (command.product as Product).catalog = rawProduct.catalog;
    const workspace = current.current;
    if (!workspace) throw new Error("Abre tu finca con conexión primero.");
    const next = applyCommand(workspace, command);
    writeVersion.current += 1;
    setProblem("");
    if (workspace.demo) {
      update(next);
      return command.clientId;
    }
    const canQueue = command.type === "execute";
    if (!navigator.onLine) {
      if (!canQueue)
        throw new Error("Necesitas conexión para guardar este cambio.");
      await enqueue(workspace, command);
      update(next);
      setPending(
        (await queued(workspace.actorId, workspace.organizationId)).length,
      );
      setMessage("Actividad guardada. Se enviará cuando vuelva la señal.");
      return command.clientId;
    }
    // Primero persistir en cola: protege también la pérdida de red durante el envío.
    if (canQueue) {
      await enqueue(workspace, command);
      update(next);
    }
    let response: Response;
    try {
      response = await fetch("/api/field", {
        method: "POST",
        headers: { "content-type": "application/json", "x-yuca-farm": workspace.organizationId },
        body: JSON.stringify(command),
      });
    } catch {
      if (canQueue) {
        setPending(
          (await queued(workspace.actorId, workspace.organizationId)).length,
        );
        setMessage("Actividad guardada. Pendiente de sincronizar.");
        return command.clientId;
      }
      throw new Error("No pudimos guardar. Revisa tu conexión.");
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (canQueue) {
        await dequeue(command.clientId);
        update(workspace);
      }
      throw new Error(result.error ?? "No pudimos guardar el cambio.");
    }
    if (canQueue) await dequeue(command.clientId);
    const refreshed = await fetch("/api/field", { cache: "no-store" }).catch(
      () => null,
    );
    if (refreshed?.ok) update(await refreshed.json());
    else update(next);
    setPending(
      (await queued(workspace.actorId, workspace.organizationId)).length,
    );
    return result.id ?? command.clientId;
  };
  if (!ready)
    return (
      <p className="quiet-empty" role="status">
        Abriendo tu finca…
      </p>
    );
  if (!state)
    return (
      <Empty title="Tu finca estará aquí">
        <p>
          Abre YucaApp con conexión una vez para guardar tus lotes recientes.
        </p>
        <Link className="button" href="/hoy">
          Volver a intentar
        </Link>
      </Empty>
    );
  const chosenLot = state.lots.find((l) => l.id === selected?.lotId);
  const chosen = chosenLot?.activities.find(
    (a) => a.id === selected?.activityId,
  );
  const section = path.split("/")[1];
  const id = path.split("/")[2];
  function open(lot: Lot, activity: LotActivity) {
    setSelected({ lotId: lot.id, activityId: activity.id });
  }
  return (
    <>
      <div className="session-strip">
        <span
          className={`sync-label ${pending ? "pending" : ""}`}
          role="status"
        >
          <Icon name={pending || !online ? "cloud" : "check"} />
          {state.demo
            ? "Demostración en este dispositivo"
            : pending
              ? `${pending} pendiente${pending === 1 ? "" : "s"} de sincronizar`
              : !online
                ? "Sin conexión · copia del dispositivo"
                : "Sincronizado"}
        </span>
        {pending > 0 && online && (
          <button
            className="text-button"
            onClick={() => window.dispatchEvent(new Event("online"))}
          >
            Reintentar envío
          </button>
        )}
        {!state.demo && (
          <button
            className="text-button"
            type="button"
            onClick={async () => {
              if (pending) {
                setProblem(
                  "Conecta el teléfono y espera a que se envíen tus registros antes de salir.",
                );
                return;
              }
              await browserSupabase().auth.signOut();
              await clearFieldCache();
              window.location.assign("/acceso");
            }}
          >
            Salir
          </button>
        )}
      </div>
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {section === "planes" ? (
        id === "nuevo" ? (
          <NewPlan workspace={state} mutate={mutate} />
        ) : id ? (
          <PlanView
            key={id}
            workspace={state}
            planId={id}
            mutate={mutate}
            notify={setMessage}
          />
        ) : (
          <Plans workspace={state} mutate={mutate} notify={setMessage} />
        )
      ) : section === "finca" ? (
        id === "miembros" ? <FarmAccount farmId={state.organizationId} actorId={state.actorId}/> : id === "nuevo" ? (
          <NewLot workspace={state} mutate={mutate} />
        ) : id ? (
          <LotView
            workspace={state}
            lotId={id}
            mutate={mutate}
            onOpen={open}
            notify={setMessage}
          />
        ) : (
          <Farm workspace={state} mutate={mutate} notify={setMessage} />
        )
      ) : (
        <Today workspace={state} onOpen={open} />
      )}
      {message && (
        <div className="field-toast" role="status">
          <Icon name="check" />
          {message}
        </div>
      )}
      {chosen && chosenLot && (
        <ExecutionSheet
          key={chosen.id}
          activity={chosen}
          lot={chosenLot}
          workspace={state}
          mutate={mutate}
          notify={setMessage}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}

function Plans({
  workspace,
  mutate,
  notify,
}: {
  workspace: Workspace;
  mutate: Mutate;
  notify: (s: string) => void;
}) {
  const [catalog, setCatalog] = useState(false);
  return (
    <>
      <Header title="Planes" eyebrow="La forma de cuidar tu cultivo">
        {workspace.planner && (
          <Link className="button" href="/planes/nuevo">
            <Icon name="plus" />
            Nuevo plan
          </Link>
        )}
      </Header>
      {!workspace.plans.length ? (
        <Empty icon="plan" title="Todavía no tienes planes">
          <p>Crea tu primer programa de manejo.</p>
          {workspace.planner && (
            <Link className="button" href="/planes/nuevo">
              Crear plan
            </Link>
          )}
        </Empty>
      ) : (
        <div className="plan-grid">
          {newestPlans(workspace.plans).map((p) => (
            <Link href={`/planes/${p.id}`} className="plan-card" key={p.id}>
              <div className="plan-card-top">
                <span className="large-symbol">
                  <Icon name="leaf" />
                </span>
                <span className="version-label">Versión {p.version}</span>
              </div>
              <div>
                <span className="eyebrow">Yuca · ciclo de cultivo</span>
                <h2>{p.name}</h2>
                <p>{p.activities.length} actividades</p>
              </div>
              <div className="mini-phases" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <span className="card-link">
                Ver plan
                <Icon name="arrow" />
              </span>
            </Link>
          ))}
        </div>
      )}
      <div className="section-footer">
        <Icon name="plan" />
        <span>Un mismo plan puede acompañar varios lotes.</span>
      </div>
      <ArchivedList
        title="Planes archivados"
        workspace={workspace}
        notify={notify}
        items={workspace.archivedPlans.map((p) => ({
          key: p.familyId,
          name: `${p.name} · v${p.version}`,
          reason: p.reason,
        }))}
        onRestore={async (familyId) => {
          await mutate({ type: "restorePlan", clientId: crypto.randomUUID(), familyId });
        }}
      />
      <button className="button secondary" onClick={() => setCatalog(true)}>
        <Icon name="bottle" />
        Catálogo de insumos
      </button>
      {catalog && (
        <Catalog
          workspace={workspace}
          mutate={mutate}
          onClose={() => setCatalog(false)}
        />
      )}
    </>
  );
}
function Catalog({
  workspace,
  mutate,
  onClose,
}: {
  workspace: Workspace;
  mutate: Mutate;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [retired, setRetired] = useState(false);
  const [editing, setEditing] = useState<Product | null | undefined>(undefined);
  return (
    <Sheet title="Catálogo de insumos" onClose={onClose}>
      <div className="field-form">
        <label>
          Buscar producto
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nombre o ingrediente"
          />
        </label>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={retired}
            onChange={(e) => setRetired(e.target.checked)}
          />
          Incluir retirados
        </label>
        <div className="picker-list">
          {workspace.products
            .filter(
              (p) =>
                (p.active || retired) &&
                `${p.name} ${p.ingredient}`
                  .toLocaleLowerCase()
                  .includes(search.toLocaleLowerCase()),
            )
            .map((p) => (
              <button
                key={p.id}
                className="picker-option"
                onClick={() => setEditing(p)}
              >
                <Icon name="bottle" />
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {p.active
                      ? p.ingredient || p.category
                      : "Retirado · historial conservado"}
                  </small>
                  {!workspace.demo && (
                    <span className={`catalog-tag sfe-${p.catalog?.situacion ?? "none"}`}>
                      {!p.catalog
                        ? "Sin ficha SFE"
                        : p.catalog.situacion === "activo"
                          ? `SFE · registro ${p.catalog.registro ?? ""}`
                          : p.catalog.situacion === "cancelado"
                            ? "Registro cancelado"
                            : p.catalog.situacion === "revisar"
                              ? "Registro por aclarar"
                              : "Registro de grupo"}
                    </span>
                  )}
                </span>
                <Icon name="edit" />
              </button>
            ))}
        </div>
        <button className="button secondary" onClick={() => setEditing(null)}>
          <Icon name="plus" />
          Crear producto
        </button>
      </div>
      {editing !== undefined && (
        <Sheet
          title={editing ? "Editar producto" : "Crear producto"}
          onClose={() => setEditing(undefined)}
        >
          {!workspace.planner && editing ? (
            <>
              <p>La edición del catálogo corresponde al técnico o al administrador.</p>
              {editing.catalog && <CatalogCard entry={editing.catalog} />}
            </>
          ) : (
            <ProductForm
              catalog={!workspace.demo}
              product={editing ?? undefined}
              onCancel={() => setEditing(undefined)}
              onSave={async (p) => {
                await mutate({
                  type: "product",
                  clientId: crypto.randomUUID(),
                  product: p,
                });
                setEditing(undefined);
              }}
            />
          )}
        </Sheet>
      )}
    </Sheet>
  );
}
function NewPlan({
  workspace,
  mutate,
}: {
  workspace: Workspace;
  mutate: Mutate;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"zero" | "copy" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const source = workspace.plans.find((p) => p.id === f.get("source"));
    const id = crypto.randomUUID();
    setBusy(true);
    try {
      const activities =
        mode === "copy" && source
          ? clonePlan(source, String(f.get("name"))).activities
          : [];
      const result = await mutate({
        type: "savePlan",
        clientId: id,
        sourceId: null,
        familyId: id,
        name: String(f.get("name")),
        activities,
      });
      router.push(`/planes/${result}/editar`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos crear el plan.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Header title="Nuevo plan" back="/planes" />
      <div className="focused-content">
        <h2>¿Cómo quieres empezar?</h2>
        <div className="start-choices">
          <button
            className={`large-choice ${mode === "zero" ? "selected" : ""}`}
            type="button"
            aria-pressed={mode === "zero"}
            onClick={() => setMode("zero")}
          >
            <Icon name="plus" />
            <strong>Empezar de cero</strong>
            <small>Tu propio programa, paso a paso.</small>
          </button>
          <button
            className={`large-choice ${mode === "copy" ? "selected" : ""}`}
            disabled={!workspace.plans.length}
            type="button"
            aria-pressed={mode === "copy"}
            onClick={() => setMode("copy")}
          >
            <Icon name="copy" />
            <strong>Usar un plan existente</strong>
            <small>Crea una copia para adaptarla.</small>
          </button>
        </div>
        {mode && (
          <form className="field-form surface" onSubmit={save}>
            {mode === "copy" && (
              <label>
                Plan para copiar
                <select name="source" required aria-label="Plan para copiar">
                  {newestPlans(workspace.plans).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · v{p.version}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Nombre del nuevo plan
              <input
                autoFocus
                name="name"
                required
                minLength={2}
                maxLength={120}
                placeholder="Ej. Plan Pablo Test"
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" disabled={busy}>
              {busy ? "Creando…" : "Crear plan"}
              <Icon name="arrow" />
            </button>
          </form>
        )}
      </div>
    </>
  );
}
function PlanView({
  workspace,
  planId,
  mutate,
  notify,
}: {
  workspace: Workspace;
  planId: string;
  mutate: Mutate;
  notify: (s: string) => void;
}) {
  const router = useRouter();
  const path = usePathname();
  const plan = workspace.plans.find((p) => p.id === planId);
  const [editing, setEditing] = useState(path.endsWith("/editar"));
  const [draft, setDraft] = useState(plan ? structuredClone(plan) : null);
  const [activity, setActivity] = useState<PlanActivity | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<PlanActivity | null>(null);
  if (!plan || !draft)
    return (
      <Empty title="No encontramos este plan">
        <Link href="/planes">Ver planes</Link>
      </Empty>
    );
  const used = workspace.lots.filter((l) => l.planId === plan.id).length;
  const latest = !workspace.plans.some(
    (p) => p.familyId === plan.familyId && p.version > plan.version,
  );
  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const id = await mutate({
        type: "savePlan",
        clientId: crypto.randomUUID(),
        sourceId: planId,
        familyId: draft.familyId,
        name: draft.name,
        activities: draft.activities,
        config: planConfig(draft.config),
      });
      notify("Plan listo para usar");
      router.push(`/planes/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos guardar el plan.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Header
        title={editing ? "Editar plan" : plan.name}
        back="/planes"
        eyebrow={`Yuca · versión ${plan.version}`}
      >
        {workspace.planner && !editing && latest && (
          <button type="button" onClick={() => setEditing(true)}>
            <Icon name="edit" />
            Editar plan
          </button>
        )}
      </Header>
      {!editing && (
        <PlanAdmin
          workspace={workspace}
          plan={plan}
          mutate={mutate}
          notify={notify}
          onArchived={() => router.push("/planes")}
        />
      )}
      {editing ? (
        <div className="edit-plan-toolbar surface">
          <label>
            Nombre del plan
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              maxLength={120}
            />
          </label>
          <details className="editor-section">
            <summary>Etapas y cosecha del plan</summary>
            <p className="small-text">
              Sólo deciden qué se ve por defecto en cada etapa; no mueven labores.
            </p>
            <div className="form-pair">
              {(
                [
                  ["prepStart", "Preparación desde (D−)", -1],
                  ["engStart", "Engrosamiento desde (D+)", 1],
                  ["harvest", "Cosecha prevista (D+)", 1],
                ] as const
              ).map(([key, label, sign]) => {
                const c = planConfig(draft.config);
                return (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={Math.abs(c[key])}
                      onChange={(e) => {
                        const v = Math.abs(Number(e.target.value) || 0);
                        if (!v) return;
                        setDraft({ ...draft, config: { ...c, [key]: sign * v } });
                      }}
                    />
                  </label>
                );
              })}
            </div>
          </details>
          <p className="small-text">
            Al guardar se crea una nueva versión. Los lotes conservan su
            programa.
          </p>
          <div className="form-actions">
            <button
              className="button secondary"
              onClick={() => {
                setDraft(structuredClone(plan));
                setEditing(false);
              }}
            >
              Cancelar
            </button>
            <button disabled={busy} onClick={save}>
              {busy ? "Guardando…" : "Guardar versión"}
            </button>
          </div>
        </div>
      ) : (
        <div className="plan-summary">
          <span>
            <Icon name="plan" />
            {plan.activities.length} actividades
          </span>
          <span>
            <Icon name="finca" />
            {used} {used === 1 ? "lote usa" : "lotes usan"} esta versión
          </span>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <PlanBoard
        activities={editing ? draft.activities : plan.activities}
        config={planConfig(editing ? draft.config : plan.config)}
        products={workspace.products}
        editing={editing}
        onOpen={(a) => setDetail(a)}
        onEdit={(a) => setActivity(a)}
        onDuplicate={(a) =>
          setDraft({
            ...draft,
            activities: [
              ...draft.activities,
              { ...structuredClone(a), id: crypto.randomUUID(), name: `${a.name} (copia)` },
            ],
          })
        }
        onDelete={(a) => {
          if (window.confirm(`¿Eliminar esta labor del plan?\n${a.name}`))
            setDraft({ ...draft, activities: draft.activities.filter((x) => x.id !== a.id) });
        }}
      />
      {editing && (
        <button
          className="button secondary add-activity"
          onClick={() => setActivity({ ...emptyActivity(), name: "" })}
        >
          <Icon name="plus" />
          Actividad
        </button>
      )}
      {!plan.activities.length && !editing && (
        <Empty icon="plan" title="Tu plan comienza aquí">
          <p>Agrega la primera labor del cultivo.</p>
          {workspace.planner && (
            <button onClick={() => setEditing(true)}>
              Agregar actividades
            </button>
          )}
        </Empty>
      )}
      {activity && (
        <ActivityEditor
          activity={activity}
          workspace={workspace}
          mutate={mutate}
          config={planConfig(draft.config)}
          activities={draft.activities}
          onClose={() => setActivity(null)}
          onSave={(a) => {
            setDraft({
              ...draft,
              activities: [...draft.activities.filter((x) => x.id !== a.id), a],
            });
            setActivity(null);
          }}
        />
      )}
      {detail && (
        <Sheet title={detail.name} onClose={() => setDetail(null)}>
          <p className="time-summary">{describeTiming(detail.day, detail.endDay)}</p>
          <div className="detail-facts">
            <span>
              <Icon name={detail.phase === "preparacion" ? "tractor" : detail.phase === "vegetativo" ? "leaf" : "root"} />
              {phaseNames[detail.phase]}
            </span>
            {detail.method && <span>{methodNames[detail.method]}</span>}
            {!detail.mandatory && <span>Opcional</span>}
          </div>
          {detail.description && <p>{detail.description}</p>}
          {detail.inputs.length > 0 && (
            <div className="input-list">
              <h3 className="period-label">Insumos</h3>
              {detail.inputs.map((i) => {
                const p = workspace.products.find((p) => p.id === i.productId);
                return (
                  <div className="input-display" key={i.productId}>
                    <span className="activity-symbol">
                      <Icon name="bottle" />
                    </span>
                    <div>
                      <h3>{p?.name ?? "Producto histórico"}</h3>
                      <p>
                        {i.dose} {i.unit}
                      </p>
                      {p?.ingredient && <p className="small-text">{p.ingredient}</p>}
                      {isSpray(detail) && <DoseCalculator dose={i.dose} unit={i.unit} />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {(editing || (workspace.planner && latest)) && (
            <button
              className="full-width"
              onClick={() => {
                if (!editing) setEditing(true);
                setActivity(detail);
                setDetail(null);
              }}
            >
              <Icon name="edit" />
              Editar labor
            </button>
          )}
          {editing && (
            <div className="detail-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setDraft({
                    ...draft,
                    activities: [
                      ...draft.activities,
                      { ...structuredClone(detail), id: crypto.randomUUID(), name: `${detail.name} (copia)` },
                    ],
                  });
                  notify("Labor duplicada");
                  setDetail(null);
                }}
              >
                <Icon name="copy" />
                Duplicar
              </button>
              <button
                type="button"
                className="button secondary danger"
                onClick={() => {
                  if (!window.confirm(`¿Eliminar esta labor del plan?\n${detail.name}`)) return;
                  setDraft({ ...draft, activities: draft.activities.filter((x) => x.id !== detail.id) });
                  notify("Labor eliminada. Guarda la versión para confirmar.");
                  setDetail(null);
                }}
              >
                <Icon name="trash" />
                Eliminar
              </button>
            </div>
          )}
        </Sheet>
      )}
    </>
  );
}
function Timeline<T extends PlanActivity>({
  activities,
  render,
}: {
  activities: T[];
  render: (activity: T) => ReactNode;
}) {
  return (
    <div className="crop-timeline">
      {phases.map((phase) => {
        const items = sortedActivities(activities).filter(
          (a) => a.phase === phase,
        );
        if (!items.length) return null;
        return (
          <section className={`timeline-phase phase-${phase}`} key={phase}>
            <div className="phase-heading">
              <span className="phase-node">
                <Icon
                  name={
                    phase === "preparacion"
                      ? "tractor"
                      : phase === "vegetativo"
                        ? "leaf"
                        : "root"
                  }
                />
              </span>
              <div>
                <h2>{phaseNames[phase]}</h2>
                <span>
                  {phase === "preparacion"
                    ? "Preparar y establecer"
                    : phase === "vegetativo"
                      ? "Crecer y cuidar"
                      : "Desarrollar y cosechar"}
                </span>
              </div>
              <small>{items.length} labores</small>
            </div>
            <div className="phase-activities">
              {items.map((a) => (
                <div className="timeline-item" key={a.id}>
                  {render(a)}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Farm({
  workspace,
  mutate,
  notify,
}: {
  workspace: Workspace;
  mutate: Mutate;
  notify: (s: string) => void;
}) {
  return (
    <>
      <Header title="Mi finca" eyebrow="Cada lote, su propia historia">
        {workspace.owner && (
          <Link className="button" href="/finca/nuevo">
            <Icon name="plus" />
            Nuevo lote
          </Link>
        )}
      </Header>
      {!workspace.demo && <p><a className="text-button" href="/finca/miembros">Miembros y cuenta de la finca</a></p>}
      {!workspace.owner && (
        <p className="small-text">Solo el administrador de la finca crea y edita lotes.</p>
      )}
      <AdoptionPanel workspace={workspace} />
      {workspace.lots.length ? (
        <div className="lot-grid">
          {workspace.lots.map((lot, i) => {
            const done = lot.activities.filter(
              (a) => fieldState(a) === "realizada" && !a.extra,
            ).length;
            const total = lot.activities.filter(
              (a) => !a.extra && fieldState(a) !== "no_requerida",
            ).length;
            const age = daysBetween(lot.plantingDate);
            return (
              <Link href={`/finca/${lot.id}`} className="lot-card" key={lot.id}>
                <div
                  className={`lot-landscape landscape-${i % 3}`}
                  aria-hidden="true"
                >
                  <Icon
                    name={age < 0 ? "tractor" : age >= 90 ? "root" : "leaf"}
                  />
                  <div className="field-lines">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <span className="landscape-label">
                    {age < 0 ? "Preparación" : `Día ${age}`}
                  </span>
                </div>
                <div className="lot-card-content">
                  <div className="row-between">
                    <h2>{lot.name}</h2>
                    <Icon name="arrow" />
                  </div>
                  <p>
                    {lot.variety} <span>·</span>{" "}
                    {lot.areaHa.toLocaleString("es-CR")} ha
                  </p>
                  <div className="lot-card-progress">
                    <span>
                      {done} de {total} realizadas
                    </span>
                    <progress
                      value={done}
                      max={total || 1}
                      aria-label={`Progreso de ${lot.name}`}
                    />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <Empty title="Todavía no hay lotes">
          <p>Crea un lote y asígnale un plan.</p>
          {workspace.owner && (
            <Link className="button" href="/finca/nuevo">
              Crear lote
            </Link>
          )}
        </Empty>
      )}
      <ArchivedList
        title="Lotes archivados"
        workspace={workspace}
        notify={notify}
        items={workspace.archivedLots.map((l) => ({ key: l.id, name: l.name, reason: l.reason }))}
        onRestore={async (lotId) => {
          await mutate({ type: "restoreLot", clientId: crypto.randomUUID(), lotId });
        }}
      />
    </>
  );
}
function NewLot({
  workspace,
  mutate,
}: {
  workspace: Workspace;
  mutate: Mutate;
}) {
  const router = useRouter();
  const [other, setOther] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const areaHa = parseDecimal(f.get("area"));
    if (!(areaHa != null && areaHa > 0 && areaHa <= 1000)) {
      setError("Escribe el área en hectáreas, por ejemplo 0,30.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const id = await mutate({
        type: "createLot",
        clientId: crypto.randomUUID(),
        name: String(f.get("name")),
        variety: String(f.get(other ? "other" : "variety")),
        areaHa,
        plantingDate: String(f.get("date")),
        planId: String(f.get("plan")),
      });
      router.push(`/finca/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos crear el lote.");
    } finally {
      setBusy(false);
    }
  }
  const plans = newestPlans(workspace.plans).filter((p) => p.activities.length);
  return (
    <>
      <Header
        title="Nuevo lote"
        back="/finca"
        eyebrow="El inicio de un nuevo ciclo"
      />
      {!plans.length ? (
        <Empty icon="plan" title="Primero necesitas un plan">
          <Link className="button" href="/planes/nuevo">
            Crear plan
          </Link>
        </Empty>
      ) : (
        <form className="field-form surface focused-content" onSubmit={save}>
          <label>
            Nombre del lote
            <input
              autoFocus
              name="name"
              minLength={2}
              maxLength={120}
              required
              placeholder="Ej. Lote Test"
            />
          </label>
          <label>
            Fecha estimada de siembra
            <input name="date" type="date" required defaultValue={todayISO()} />
          </label>
          <label>
            Plan
            <select required name="plan" aria-label="Plan">
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · v{p.version}
                </option>
              ))}
            </select>
          </label>
          <div className="form-pair">
            <label>
              Variedad
              <select
                name="variety"
                onChange={(e) => setOther(e.target.value === "Otra")}
              >
                {["Valencia", "Señorita", "Mangí", "Otra"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Área (hectáreas)
              <input
                {...decimalField}
                name="area"
                required
                placeholder="0,30"
              />
            </label>
          </div>
          {other && (
            <label>
              Nombre de la variedad
              <input name="other" maxLength={80} required />
            </label>
          )}
          <div className="quiet-note">
            <Icon name="today" />
            Las fechas del programa se calculan desde la siembra.
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy}>
            {busy ? "Creando…" : "Crear lote"}
            <Icon name="leaf" />
          </button>
        </form>
      )}
    </>
  );
}
function LotView({
  workspace,
  lotId,
  mutate,
  onOpen,
  notify,
}: {
  workspace: Workspace;
  lotId: string;
  mutate: Mutate;
  onOpen: (l: Lot, a: LotActivity) => void;
  notify: (s: string) => void;
}) {
  const router = useRouter();
  const lot = workspace.lots.find((l) => l.id === lotId);
  const [dateSheet, setDateSheet] = useState(false);
  const [extra, setExtra] = useState(false);
  const [selectedDate, setSelectedDate] = useState(
    lot?.plantingDate ?? todayISO(),
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!lot)
    return (
      <Empty title="No encontramos este lote">
        <Link href="/finca">Ver finca</Link>
      </Empty>
    );
  const planned = lot.activities.filter(
    (a) => !a.extra && fieldState(a) !== "no_requerida",
  );
  const done = planned.filter((a) => fieldState(a) === "realizada").length;
  const overdue = planned.filter((a) => fieldState(a) === "atrasada").length;
  const percent = planned.length
    ? Math.round((done / planned.length) * 100)
    : 0;
  const canMove = lot.plantingDate >= todayISO();
  let impact: ReturnType<typeof plantingImpact> | null = null;
  try {
    impact = plantingImpact(lot, selectedDate);
  } catch {}
  return (
    <>
      <Header
        title={lot.name}
        back="/finca"
        eyebrow={`${lot.variety} · ${lot.areaHa.toLocaleString("es-CR")} ha`}
      >
        <span className="large-dds">
          {(() => {
            const age = daysBetween(lot.plantingDate);
            return age < 0 ? `Faltan ${-age} días para sembrar` : age === 0 ? "Día de siembra" : `Día ${age}`;
          })()}
        </span>
      </Header>
      <div className="lot-context">
        <span>
          <Icon name="leaf" />
          Siembra {longDate(lot.plantingDate)}
        </span>
        {canMove && workspace.owner && (
          <button className="text-button" onClick={() => setDateSheet(true)}>
            Cambiar fecha
          </button>
        )}
        <span>
          <Icon name="plan" />
          {lot.planName} · v{lot.planVersion}
        </span>
      </div>
      <PlanUpdate workspace={workspace} lot={lot} mutate={mutate} notify={notify} />
      <LotAdmin
        key={`${lot.id}-${lot.name}-${lot.areaHa}-${lot.variety}`}
        workspace={workspace}
        lot={lot}
        mutate={mutate}
        notify={notify}
        onArchived={() => router.push("/finca")}
      />
      <section className="lot-progress surface">
        <div className="row-between">
          <h2>
            {done} de {planned.length} actividades realizadas
          </h2>
          <strong>{percent}%</strong>
        </div>
        <progress
          value={done}
          max={planned.length || 1}
          aria-label="Progreso del lote"
        />
        <div className="progress-legend">
          <span>
            <Icon name="check" />
            {done} realizadas
          </span>
          <span>
            <Icon name="clock" />
            {planned.length - done - overdue} pendientes
          </span>
          <span>
            <Icon name="alert" />
            {overdue} atrasadas
          </span>
        </div>
      </section>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Plan y realidad, juntos</span>
          <h2>Línea de vida del lote</h2>
        </div>
        <button className="button secondary" onClick={() => setExtra(true)}>
          <Icon name="plus" />
          Actividad adicional
        </button>
      </div>
      <Timeline
        activities={lot.activities}
        render={(a) => (
          <ActivityCard activity={a} lot={lot} onOpen={() => onOpen(lot, a)} />
        )}
      />
      {dateSheet && (
        <Sheet
          title="Cambiar fecha de siembra"
          onClose={() => setDateSheet(false)}
        >
          <div className="field-form">
            <label>
              Nueva fecha
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
            </label>
            <div className="impact-preview">
              <strong>
                {impact?.moved.length ?? 0} actividades se recalcularán
              </strong>
              <p>
                Las labores ejecutadas y las fechas originales se conservan.
              </p>
              {impact?.lot.activities
                .filter((a) => impact.moved.includes(a.id))
                .slice(0, 4)
                .map((a) => (
                  <div key={a.id}>
                    <span>{a.name}</span>
                    <strong>{shortDate(a.date)}</strong>
                  </div>
                ))}
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              disabled={
                busy || !selectedDate || selectedDate === lot.plantingDate
              }
              onClick={async () => {
                setBusy(true);
                try {
                  await mutate({
                    type: "plantingDate",
                    clientId: crypto.randomUUID(),
                    lotId: lot.id,
                    date: selectedDate,
                    expectedDate: lot.plantingDate,
                  });
                  setDateSheet(false);
                  notify("Fecha actualizada");
                } catch (e) {
                  setError(
                    e instanceof Error
                      ? e.message
                      : "No pudimos cambiar la fecha.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              Confirmar cambio
            </button>
          </div>
        </Sheet>
      )}
      {extra && (
        <ExtraActivity
          lot={lot}
          workspace={workspace}
          mutate={mutate}
          onClose={() => setExtra(false)}
          notify={notify}
        />
      )}
    </>
  );
}
function ActivityCard({
  activity: a,
  lot,
  onOpen,
  agenda = false,
}: {
  activity: LotActivity;
  lot: Lot;
  onOpen: () => void;
  agenda?: boolean;
}) {
  const execution = latestExecution(a);
  const deviation = execution
    ? dateDifference(a.originalDate, execution.date)
    : 0;
  const done = fieldState(a) === "realizada";
  return (
    <article className={`timeline-card ${done ? "is-done" : ""}`}>
      <button
        className={`activity-symbol phase-${a.phase}`}
        onClick={onOpen}
        aria-label={`Ver ${a.name}`}
      >
        <Icon name={activityIcon(a.name)} />
      </button>
      <div className="activity-body">
        <div className="row-wrap">
          <span className="dds-tag">
            {describeTiming(a.day, a.endDay)}
          </span>
          {a.extra && (
            <span className="extra-label">
              <Icon name="plus" />
              Adicional
            </span>
          )}
        </div>
        <button className="activity-name" onClick={onOpen}>
          <h3>{a.name}</h3>
        </button>
        <p className="activity-meta">
          {agenda ? `${lot.name} · ` : ""}
          {shortDate(a.date)}
          {a.endDate !== a.date ? ` – ${shortDate(a.endDate)}` : ""}
        </p>
        <Status activity={a} />
        {execution && (
          <div className="plan-real">
            <span>
              Plan <strong>{shortDate(a.originalDate)}</strong>
            </span>
            <Icon name="arrow" />
            <span>
              Real <strong>{shortDate(execution.date)}</strong>
            </span>
            {deviation !== 0 && (
              <span className="deviation">
                {deviation > 0 ? "+" : ""}
                {deviation} días
              </span>
            )}
          </div>
        )}
      </div>
      <button
        className={`button ${done || a.decision !== "ninguna" ? "secondary" : ""} card-action`}
        onClick={onOpen}
      >
        {done || a.decision !== "ninguna" ? "Ver detalle" : "Registrar"}
      </button>
    </article>
  );
}
function Today({
  workspace,
  onOpen,
}: {
  workspace: Workspace;
  onOpen: (l: Lot, a: LotActivity) => void;
}) {
  const today = todayISO();
  const agenda = workspace.lots
    .flatMap((l) => l.activities.map((a) => ({ l, a })))
    .sort((a, b) => a.a.date.localeCompare(b.a.date));
  const todayItems = agenda.filter(({ a }) => fieldState(a) === "hoy");
  const late = agenda.filter(
    ({ a }) => fieldState(a) === "atrasada" || fieldState(a) === "parcial",
  );
  const next = agenda.filter(
    ({ a }) =>
      fieldState(a) === "proxima" &&
      a.date > today &&
      a.date <= addDays(today, 7),
  );
  return (
    <>
      <Header
        title="Hoy"
        eyebrow={new Intl.DateTimeFormat("es-CR", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "America/Costa_Rica",
        }).format(new Date())}
      />
      {!workspace.demo &&
        (workspace.members.find((m) => m.id === workspace.actorId)?.name ?? "Persona de la finca") ===
          "Persona de la finca" && (
          <p className="notice">
            Escribe tu nombre para que el equipo sepa quién hizo cada registro.{" "}
            <Link href="/finca/miembros">Escribir mi nombre</Link>
          </p>
        )}
      {!workspace.lots.length ? (
        <Empty title="Tu próxima labor empieza aquí">
          {workspace.owner ? (
            <Link className="button" href="/finca/nuevo">
              Crear mi primer lote
            </Link>
          ) : (
            <p className="small-text">El administrador de la finca crea los lotes.</p>
          )}
        </Empty>
      ) : (
        <>
          <div className="today-intro">
            <div className="today-art" aria-hidden="true">
              <Icon name="leaf" />
            </div>
            <div>
              <h2>
                {todayItems.length
                  ? `${todayItems.length} ${todayItems.length === 1 ? "labor para" : "labores para"} hoy`
                  : "Un buen día para cuidar tu cultivo"}
              </h2>
              <p>
                {late.length
                  ? `${late.length} ${late.length === 1 ? "labor necesita" : "labores necesitan"} atención.`
                  : "Tu finca, un paso a la vez."}
              </p>
            </div>
          </div>
          {[
            {
              title: "Para hoy",
              items: todayItems,
              empty: "No hay labores programadas para hoy.",
              icon: "today",
            },
            {
              title: "Atrasadas",
              items: late,
              empty: "Todo al día por aquí.",
              icon: "alert",
            },
            {
              title: "Próximas",
              items: next,
              empty: "Sin labores en los próximos 7 días.",
              icon: "clock",
            },
          ].map((group) => (
            <section className="agenda-section" key={group.title}>
              <div className="section-heading">
                <h2>
                  <Icon name={group.icon} />
                  {group.title}
                </h2>
                <span className="count-label">{group.items.length}</span>
              </div>
              <div className="agenda-list">
                {group.items.length ? (
                  group.items.map(({ l, a }) => (
                    <ActivityCard
                      key={a.id}
                      lot={l}
                      activity={a}
                      agenda
                      onOpen={() => onOpen(l, a)}
                    />
                  ))
                ) : (
                  <p className="quiet-empty">{group.empty}</p>
                )}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}

// Insumos previstos como punto de partida del registro: cada uno se marca «Se aplicó»
// o «No se aplicó», y la cantidad se ajusta a lo real.
const ACTUAL_UNITS = ["cc", "ml", "L", "g", "kg", "unidad"];
function plannedActual(a: LotActivity, lot: Lot): Execution["inputs"] {
  return a.inputs.map((i) => {
    const q = plannedQuantity(i, a, lot);
    if (q && ACTUAL_UNITS.includes(q.unit))
      return { productId: i.productId, unit: q.unit, amount: Math.round(q.value * 1000) / 1000, applied: true };
    const base = i.unit.split("/")[0];
    return { productId: i.productId, unit: ACTUAL_UNITS.includes(base) ? base : "unidad", applied: true };
  });
}
function ExecutionSheet({
  activity: a,
  lot,
  workspace,
  mutate,
  notify,
  onClose,
}: {
  activity: LotActivity;
  lot: Lot;
  workspace: Workspace;
  mutate: Mutate;
  notify: (s: string) => void;
  onClose: () => void;
}) {
  const existing = latestExecution(a);
  const [saved, setSaved] = useState<Execution | undefined>(existing);
  const [details, setDetails] = useState(false);
  const [other, setOther] = useState(false);
  const [no, setNo] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState(existing?.note ?? "");
  const [reason, setReason] = useState("");
  const [actual, setActual] = useState<Execution["inputs"]>(
    existing?.inputs?.length ? existing.inputs : plannedActual(a, lot),
  );
  const [picker, setPicker] = useState(false);
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // 0006 · medición: desde que se abre la hoja hasta guardar, y quién lo hizo.
  const opened = useRef(Date.now());
  const [who, setWho] = useState<Who>({});
  // 0009 · corrección de un registro guardado.
  const canCorrect = !!saved && canAnnul(workspace, saved);
  const correcting = details && canCorrect;
  const whoOf = (e: Execution): Who =>
    e.responsibleId === null
      ? { responsibleId: null, reportedBy: e.reportedBy ?? "" }
      : (e.responsibleId ?? e.registeredBy ?? workspace.actorId) === workspace.actorId
        ? {}
        : { responsibleId: e.responsibleId ?? e.registeredBy };
  const [fixDate, setFixDate] = useState(existing?.date ?? todayISO());
  const [fixOutcome, setFixOutcome] = useState<Execution["outcome"]>(existing?.outcome ?? "completa");
  const [fixWho, setFixWho] = useState<Who>({});
  const [fixReason, setFixReason] = useState("");
  async function record(outcome: Execution["outcome"], when: string) {
    if (who.responsibleId === null && !who.reportedBy?.trim()) {
      setError("Escribe el nombre de la persona que hizo la labor.");
      return;
    }
    setBusy(true);
    setError("");
    const now = new Date();
    const execution: Execution = {
      id: crypto.randomUUID(),
      date: when,
      outcome,
      note: outcome === "no_realizada" ? reason : "",
      inputs: [],
      durationSec: Math.min(86400, Math.max(1, Math.round((now.getTime() - opened.current) / 1000))),
      capturedAt: now.toISOString(),
      ...(who.responsibleId === undefined
        ? {}
        : { responsibleId: who.responsibleId, reportedBy: who.reportedBy?.trim() || undefined }),
    };
    try {
      await mutate({
        type: "execute",
        clientId: crypto.randomUUID(),
        lotId: lot.id,
        activityId: a.id,
        execution,
      });
      // Datos locales para poder anular de inmediato; el servidor los confirma.
      setSaved({
        ...execution,
        registeredBy: workspace.actorId,
        registeredAt: now.toISOString(),
        indirect: !!who.responsibleId && who.responsibleId !== workspace.actorId,
      });
      notify("Actividad registrada");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos guardar.");
    } finally {
      setBusy(false);
    }
  }
  function addActual(productId: string, unit: string) {
    setActual((items) =>
      items.some((i) => i.productId === productId)
        ? items
        : [...items, { productId, unit, applied: true }],
    );
    setPicker(false);
  }
  return (
    <Sheet title={a.name} onClose={onClose}>
      <div className="execution-context">
        <span>{lot.name}</span>
        <span>
          {a.extra ? "Actividad adicional" : `Programada: ${longDate(a.date)}`}
        </span>
      </div>
      {saved && !details ? (
        <>
          <div className="recorded-confirmation">
            <span className="confirmation-icon">
              <Icon name="check" />
            </span>
            <h3>
              {saved.outcome === "no_realizada"
                ? "No realizada"
                : saved.outcome === "parcial"
                  ? "Avance registrado"
                  : "Actividad registrada"}
            </h3>
            <p>{longDate(saved.date)}</p>
          </div>
          <div className="plan-real detail-comparison">
            <span>
              Plan <strong>{shortDate(a.originalDate)}</strong>
            </span>
            <Icon name="arrow" />
            <span>
              Real <strong>{shortDate(saved.date)}</strong>
            </span>
            <span className="deviation">
              {dateDifference(a.originalDate, saved.date) > 0 ? "+" : ""}
              {dateDifference(a.originalDate, saved.date)} días
            </span>
          </div>
          {whoLabel(workspace, saved) && (
            <p className="small-text">
              Lo hizo: {whoLabel(workspace, saved)}
              {saved.indirect ? " · registrado por otra persona" : ""}
            </p>
          )}
          {saved.note && <p className="detail-note">{saved.note}</p>}
          {saved.inputs.length > 0 && (
            <div className="input-list">
              {saved.inputs.map((i) => (
                <div key={i.productId} className="input-line">
                  <Icon name="bottle" />
                  <strong>
                    {workspace.products.find((p) => p.id === i.productId)
                      ?.name ?? "Producto histórico"}
                  </strong>
                  <span>
                    {i.applied
                      ? `${i.amount ?? "Por confirmar"} ${i.unit}`
                      : "No utilizado"}
                  </span>
                </div>
              ))}
            </div>
          )}
          {saved.correctedAt && (
            <p className="small-text">Corregido el {shortDate(saved.correctedAt.slice(0, 10))}</p>
          )}
          <button
            className="button secondary full-width"
            onClick={() => {
              setFixDate(saved.date);
              setFixOutcome(saved.outcome);
              setFixWho(whoOf(saved));
              setFixReason("");
              setNote(saved.note);
              setActual(saved.inputs.length ? saved.inputs : plannedActual(a, lot));
              setDetails(true);
            }}
          >
            <Icon name={canCorrect ? "edit" : "plus"} />
            {canCorrect ? "Corregir o agregar detalles" : "Agregar detalles"}
          </button>
          <button className="text-button full-width" onClick={onClose}>
            Listo
          </button>
          <div className="sheet-admin">
            <AnnulExecution
              workspace={workspace}
              lot={lot}
              activity={a}
              execution={saved}
              mutate={mutate}
              onDone={() => {
                notify("Registro anulado");
                onClose();
              }}
            />
            <ActivityAdmin
              workspace={workspace}
              lot={lot}
              activity={a}
              mutate={mutate}
              notify={notify}
              onDone={onClose}
            />
          </div>
        </>
      ) : a.decision !== "ninguna" ? (
        <div className="quiet-empty">
          <Status activity={a} />
          <ActivityAdmin
            workspace={workspace}
            lot={lot}
            activity={a}
            mutate={mutate}
            notify={notify}
            onDone={onClose}
          />
        </div>
      ) : !details ? (
        <>
          <WhoPicker workspace={workspace} value={who} onChange={setWho} />
          <h3 className="main-question">¿Se realizó?</h3>
          <div className="execution-choices">
            <button
              disabled={busy}
              className="record-today"
              onClick={() => void record("completa", todayISO())}
            >
              <Icon name="check" />
              Sí, hoy
            </button>
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => {
                setOther(!other);
                setNo(false);
              }}
            >
              <Icon name="today" />
              Otra fecha
            </button>
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => {
                setNo(!no);
                setOther(false);
              }}
            >
              No
            </button>
          </div>
          {other && (
            <div className="field-form inline-form">
              <label>
                Fecha real
                <input
                  type="date"
                  value={date}
                  max={todayISO()}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <button
                disabled={busy}
                onClick={() => void record("completa", date)}
              >
                Guardar fecha
              </button>
            </div>
          )}
          {no && (
            <div className="field-form inline-form">
              <label>
                ¿Qué ocurrió?
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={300}
                  placeholder="Motivo breve"
                />
              </label>
              <button
                className="button secondary"
                disabled={busy || reason.trim().length < 2}
                onClick={() => void record("no_realizada", todayISO())}
              >
                No se hizo todavía
              </button>
              {workspace.planner && (
              <button
                className="text-button"
                disabled={busy || reason.trim().length < 2}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await mutate({
                      type: "decision",
                      clientId: crypto.randomUUID(),
                      lotId: lot.id,
                      activityId: a.id,
                      reason,
                    });
                    notify("Marcada como no requerida");
                    onClose();
                  } catch (e) {
                    setError(
                      e instanceof Error ? e.message : "No pudimos guardar.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Marcar como no requerida
              </button>
              )}
            </div>
          )}
          {a.inputs.length > 0 && (
            <details className="planned-inputs">
              <summary>
                <Icon name="bottle" />
                {a.inputs.length} insumos previstos
              </summary>
              {a.inputs.map((i) => (
                <div className="planned-input" key={i.productId}>
                  <strong>
                    {workspace.products.find((p) => p.id === i.productId)
                      ?.name ?? "Producto histórico"}
                  </strong>
                  <span>
                    {i.dose} {i.unit}
                  </span>
                  {isSpray(a) && <DoseCalculator dose={i.dose} unit={i.unit} />}
                </div>
              ))}
            </details>
          )}
          <div className="sheet-admin">
            <ActivityAdmin
              workspace={workspace}
              lot={lot}
              activity={a}
              mutate={mutate}
              notify={notify}
              onDone={onClose}
            />
          </div>
        </>
      ) : (
        <div className="field-form">
          {correcting && saved && (
            <fieldset className="correct-fields">
              <legend>Corregir registro</legend>
              <label>
                Fecha en que se hizo
                <input
                  type="date"
                  value={fixDate}
                  max={todayISO()}
                  onChange={(e) => setFixDate(e.target.value)}
                />
              </label>
              <label>
                Resultado
                <select
                  value={fixOutcome}
                  onChange={(e) => setFixOutcome(e.target.value as Execution["outcome"])}
                >
                  <option value="completa">Completa</option>
                  <option value="parcial">Avance parcial</option>
                  <option value="no_realizada">No se realizó</option>
                </select>
              </label>
              <WhoPicker workspace={workspace} value={fixWho} onChange={setFixWho} />
              <label>
                Motivo de la corrección (opcional)
                <input
                  value={fixReason}
                  maxLength={300}
                  placeholder="Ej.: fecha equivocada"
                  onChange={(e) => setFixReason(e.target.value)}
                />
              </label>
            </fieldset>
          )}
          <h3>Lo que realmente utilizaste</h3>
          {a.inputs.length > 0 && (
            <p className="small-text">
              Empiezan los insumos previstos. Desmarca «Se aplicó» si alguno no se usó y ajusta las cantidades.
            </p>
          )}
          {actual.map((i, index) => {
            const plan = a.inputs.find((x) => x.productId === i.productId);
            const q = plan ? plannedQuantity(plan, a, lot) : null;
            return (
            <div className={`input-editor${i.applied ? "" : " not-applied"}`} key={i.productId}>
              <div className="row-between">
                <strong>
                  {workspace.products.find((p) => p.id === i.productId)?.name ??
                    "Producto"}
                </strong>
                {!plan && (
                  <button
                    className="icon-button"
                    onClick={() =>
                      setActual(actual.filter((_, k) => k !== index))
                    }
                    aria-label="Quitar producto"
                  >
                    <Icon name="close" />
                  </button>
                )}
              </div>
              <small className="planned-line">
                {plan
                  ? `Previsto: ${q ? `${q.value} ${q.unit}` : `${plan.dose} ${plan.unit}`}`
                  : "Producto adicional"}
              </small>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={i.applied}
                  onChange={(e) =>
                    setActual(
                      actual.map((x, k) =>
                        k === index ? { ...x, applied: e.target.checked } : x,
                      ),
                    )
                  }
                />
                Se aplicó
              </label>
              {i.applied ? (
                <div className="form-pair">
                  <label>
                    Cantidad real
                    <DecimalInput
                      value={i.amount}
                      onValue={(n) =>
                        setActual(actual.map((x, k) => (k === index ? { ...x, amount: n } : x)))
                      }
                    />
                  </label>
                  <label>
                    Unidad
                    <select
                      value={i.unit}
                      onChange={(e) =>
                        setActual(
                          actual.map((x, k) =>
                            k === index ? { ...x, unit: e.target.value } : x,
                          ),
                        )
                      }
                    >
                      {["cc", "ml", "L", "g", "kg", "unidad"].map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : (
                <label>
                  No se aplicó · motivo (opcional)
                  <input
                    value={i.reason ?? ""}
                    onChange={(e) =>
                      setActual(
                        actual.map((x, k) =>
                          k === index ? { ...x, reason: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </label>
              )}
            </div>
            );
          })}
          <button className="button secondary" onClick={() => setPicker(true)}>
            <Icon name="plus" />
            Agregar producto utilizado
          </button>
          <label>
            Observación opcional
            <textarea
              value={note}
              maxLength={2000}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
            />
          </label>
          <button
            disabled={busy}
            onClick={async () => {
              if (!saved) return;
              if (correcting && fixWho.responsibleId === null && !fixWho.reportedBy?.trim()) {
                setError("Escribe el nombre de la persona que hizo la labor.");
                return;
              }
              setBusy(true);
              setError("");
              try {
                const base = { ...saved, note, inputs: actual };
                if (correcting) {
                  const responsibleId =
                    fixWho.responsibleId === undefined ? workspace.actorId : fixWho.responsibleId;
                  const execution: Execution = {
                    ...base,
                    date: fixDate,
                    outcome: fixOutcome,
                    responsibleId,
                    reportedBy: responsibleId === null ? fixWho.reportedBy?.trim() || undefined : undefined,
                  };
                  await mutate({
                    type: "correct",
                    clientId: crypto.randomUUID(),
                    lotId: lot.id,
                    activityId: a.id,
                    execution: {
                      id: execution.id,
                      date: execution.date,
                      outcome: execution.outcome,
                      note: execution.note,
                      inputs: execution.inputs,
                      responsibleId: execution.responsibleId,
                      reportedBy: execution.reportedBy,
                    },
                    reason: fixReason.trim() || undefined,
                  });
                  setSaved({ ...execution, correctedAt: new Date().toISOString() });
                  notify("Registro corregido");
                } else {
                  await mutate({
                    type: "details",
                    clientId: crypto.randomUUID(),
                    lotId: lot.id,
                    activityId: a.id,
                    execution: base,
                  });
                  setSaved(base);
                  notify("Detalles guardados");
                }
                setDetails(false);
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "No pudimos guardar los detalles.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Guardando…" : correcting ? "Guardar corrección" : "Guardar detalles"}
          </button>
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {picker && (
        <ProductPicker
          products={workspace.products}
          onClose={() => setPicker(false)}
          onPick={(p) => addActual(p.id, p.unit === "ml" ? "cc" : p.unit)}
          onCreate={() => {
            setPicker(false);
            setCreate(true);
          }}
        />
      )}
      {create && (
        <Sheet title="Crear producto" onClose={() => setCreate(false)}>
          <ProductForm
            catalog={!workspace.demo}
            onCancel={() => setCreate(false)}
            onSave={async (p) => {
              await mutate({
                type: "product",
                clientId: crypto.randomUUID(),
                product: p,
              });
              addActual(p.id, p.unit);
              setCreate(false);
            }}
          />
        </Sheet>
      )}
    </Sheet>
  );
}
function ExtraActivity({
  lot,
  workspace,
  mutate,
  onClose,
  notify,
}: {
  lot: Lot;
  workspace: Workspace;
  mutate: Mutate;
  onClose: () => void;
  notify: (s: string) => void;
}) {
  const [draft, setDraft] = useState<PlanActivity | null>(null);
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(true);
  const [initial] = useState(() => ({
    ...emptyActivity(),
    name: "",
    day: daysBetween(lot.plantingDate),
  }));
  return (
    <>
      {edit && (
        <ActivityEditor
          activity={draft ?? initial}
          workspace={workspace}
          mutate={mutate}
          timing={false}
          onClose={onClose}
          onSave={(a) => {
            setDraft(a);
            setEdit(false);
          }}
        />
      )}
      {!edit && draft && (
        <Sheet title="Actividad adicional" onClose={onClose}>
          <div className="field-form">
            <h3>{draft.name}</h3>
            <span className="extra-label">Solo para {lot.name}</span>
            <label>
              Fecha real
              <input
                type="date"
                max={todayISO()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <p className="small-text">
              Esta actividad se agrega al lote. El plan maestro se conserva.
            </p>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await mutate({
                    type: "extra",
                    clientId: crypto.randomUUID(),
                    lotId: lot.id,
                    activity: {
                      ...draft,
                      day: daysBetween(
                        lot.plantingDate,
                        new Date(`${date}T12:00:00Z`),
                      ),
                    },
                    execution: {
                      id: crypto.randomUUID(),
                      date,
                      outcome: "completa",
                      note: draft.description,
                      inputs: [],
                    },
                  });
                  notify("Actividad adicional registrada");
                  onClose();
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "No pudimos guardar.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Guardando…" : "Registrar actividad"}
            </button>
            <button className="text-button" onClick={() => setEdit(true)}>
              Editar actividad
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
