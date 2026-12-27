"use client";
import { useState, type FormEvent } from "react";
import {
  activitySchema,
  doseUnits,
  isSpray,
  methodNames,
  methods,
  phases,
  phaseNames,
  tankDoses,
  type PlanActivity,
  type PlanInput,
  type Product,
  type Workspace,
  type Command,
} from "@/lib/field/domain";
import { Sheet } from "./sheet";
import { DecimalInput } from "./decimal-input";
import { CatalogCard, CatalogSuggestions } from "./catalog";
import { appCategory, compareDose, formatSfeDose, referenceDose, type CatalogEntry } from "@/lib/field/sfe";
import { Icon } from "./icon";
import { TimeSelector } from "./time-selector";
import { DEFAULT_CONFIG, marginSentence, type PlanConfig } from "@/lib/field/timing";
export type Mutate = (command: Command) => Promise<string>;
const unitBasis = (unit: string): PlanInput["basis"] =>
  unit.includes("planta")
    ? "planta"
    : unit.includes("200L")
      ? "concentracion_mezcla"
      : unit.includes("ha") || unit.includes("m²")
        ? "superficie"
        : "total";

export function DoseCalculator({ dose, unit }: { dose: number; unit: string }) {
  const values = tankDoses(dose, unit);
  if (!values) return null;
  return (
    <div className="dose-calculator">
      <span className="eyebrow">
        <Icon name="drop" />
        Estañones de 200 L
      </span>
      <div>
        <span>1 estañón / ha</span>
        <strong>
          {values.one.toLocaleString("es-CR")} {values.unit}{" "}
          <small>por 200 L</small>
        </strong>
      </div>
      <div>
        <span>2 estañones / ha</span>
        <strong>
          {values.two.toLocaleString("es-CR")} {values.unit}{" "}
          <small>por 200 L</small>
        </strong>
      </div>
    </div>
  );
}
// 0010 · referencia del catálogo SFE junto a la dosis de una labor.
function SfeDoseHint({ product, dose, unit }: { product?: Product; dose?: number; unit: string }) {
  const entry = product?.catalog;
  if (!entry) return null;
  const ref = referenceDose(entry);
  const literal = entry.dosisEtiqueta ?? entry.dosisLiteral;
  if (!ref && !literal && entry.situacion === "activo") return null;
  const cmp = compareDose(dose, unit, ref);
  return (
    <p className={`sfe-hint${cmp && cmp !== "dentro" ? " warn" : ""}${entry.situacion === "cancelado" ? " danger" : ""}`}>
      {entry.situacion === "cancelado" && "Registro SFE cancelado o suspendido. "}
      {entry.situacion === "revisar" && "Registro SFE por aclarar. "}
      {(ref || literal) && <>Ficha SFE: {ref ? formatSfeDose(ref) : literal}</>}
      {cmp === "encima" && " · tu dosis está por encima"}
      {cmp === "debajo" && " · tu dosis está por debajo"}
    </p>
  );
}
export function ProductForm({
  product,
  onSave,
  onCancel,
  owner = true,
  catalog: catalogEnabled = true,
}: {
  product?: Product;
  onSave: (p: Product) => Promise<void>;
  onCancel: () => void;
  owner?: boolean;
  catalog?: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(product?.name ?? "");
  const [ingredient, setIngredient] = useState(product?.ingredient ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [dose, setDose] = useState<number | undefined>(product?.dose);
  const [unit, setUnit] = useState<string>(product?.doseUnit || "cc/ha");
  const [entry, setEntry] = useState<CatalogEntry | undefined>(product?.catalog);
  const [searching, setSearching] = useState(!product);
  function pick(e: CatalogEntry) {
    setEntry(e);
    setName(e.marca.replace(/^CANCELADO\s*-\s*/i, "").slice(0, 120));
    setIngredient((e.composicion ?? e.ingredientes ?? "").replace(/,\s*$/, "").slice(0, 160));
    setCategory(appCategory(e));
    const ref = referenceDose(e);
    if (ref && !product?.dose) setUnit(ref.unit);
    setSearching(false);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave({
        id: product?.id ?? crypto.randomUUID(),
        name,
        ingredient,
        category: category || "Insumo",
        unit: unit.split("/")[0],
        dose,
        doseUnit: unit,
        active: product?.active ?? true,
        catalogId: entry?.id,
        catalog: entry,
      } as Product);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "No pudimos guardar el producto.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="field-form">
      <label>
        Nombre comercial
        <input
          name="name"
          required
          minLength={2}
          maxLength={120}
          value={name}
          autoComplete="off"
          onChange={(e) => {
            setName(e.target.value);
            setSearching(true);
          }}
          placeholder="Escribe para buscar en el catálogo SFE"
        />
      </label>
      {searching && (
        <CatalogSuggestions query={name} enabled={catalogEnabled} onPick={pick} />
      )}
      {entry ? (
        <CatalogCard
          entry={entry}
          onUse={(value, u) => {
            setDose(value);
            setUnit(u);
          }}
          onUnlink={() => setEntry(undefined)}
        />
      ) : (
        catalogEnabled &&
        product &&
        !searching && (
          <button type="button" className="text-button" onClick={() => setSearching(true)}>
            <Icon name="search" />
            Buscar este producto en el catálogo SFE
          </button>
        )
      )}
      <label>
        Ingrediente activo o composición
        <input
          name="ingredient"
          maxLength={160}
          value={ingredient}
          onChange={(e) => setIngredient(e.target.value)}
        />
      </label>
      <div className="form-pair">
        <label>
          Dosis
          <DecimalInput name="dose" value={dose} onValue={setDose} />
        </label>
        <label>
          Unidad
          <select name="unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
            {doseUnits.map((u) => (
              <option key={u}>{u}</option>
            ))}
            {!doseUnits.includes(unit as (typeof doseUnits)[number]) && <option>{unit}</option>}
            <option>unidad</option>
          </select>
        </label>
      </div>
      <details>
        <summary>Categoría opcional</summary>
        <label>
          Categoría
          <input
            name="category"
            maxLength={80}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
        </label>
      </details>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button disabled={busy} type="submit">
          {busy ? "Guardando…" : "Guardar producto"}
        </button>
      </div>
      {product && owner && (
        <button
          className="text-button danger"
          type="button"
          onClick={async () => {
            if (
              window.confirm(
                `¿${product.active ? "Retirar" : "Reactivar"} ${product.name}? Su historial se conserva.`,
              )
            ) {
              setBusy(true);
              try {
                await onSave({ ...product, active: !product.active });
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "No pudimos cambiar el producto.",
                );
              } finally {
                setBusy(false);
              }
            }
          }}
        >
          <Icon name="trash" />
          {product.active ? "Retirar producto" : "Reactivar producto"}
        </button>
      )}
    </form>
  );
}
export function ProductPicker({
  products,
  onPick,
  onCreate,
  onClose,
}: {
  products: Product[];
  onPick: (p: Product) => void;
  onCreate: () => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const options = products.filter(
    (p) =>
      p.active &&
      `${p.name} ${p.ingredient}`
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase()),
  );
  return (
    <Sheet title="Elegir insumo" onClose={onClose}>
      <label className="search-field">
        <Icon name="search" />
        <span className="sr-only">Buscar producto</span>
        <input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Nombre o ingrediente"
        />
      </label>
      <div className="picker-list">
        {options.map((p) => (
          <button
            type="button"
            className="picker-option"
            key={p.id}
            onClick={() => onPick(p)}
          >
            <span className="activity-symbol">
              <Icon name="bottle" />
            </span>
            <span>
              <strong>{p.name}</strong>
              <small>{p.ingredient || p.category}</small>
            </span>
            <Icon name="plus" />
          </button>
        ))}
        {!options.length && (
          <p className="quiet-empty">No encontramos ese producto.</p>
        )}
      </div>
      <button
        className="button secondary full-width"
        type="button"
        onClick={onCreate}
      >
        <Icon name="plus" />
        Crear producto
      </button>
    </Sheet>
  );
}
export function ActivityEditor({
  activity,
  workspace,
  mutate,
  onSave,
  onClose,
  config = DEFAULT_CONFIG,
  activities = [],
  timing = true,
}: {
  activity: PlanActivity;
  workspace: Workspace;
  mutate: Mutate;
  onSave: (a: PlanActivity) => void;
  onClose: () => void;
  config?: PlanConfig;
  activities?: Pick<PlanActivity, "day" | "endDay">[];
  timing?: boolean; // falso en actividades adicionales: la fecha la da el registro
}) {
  const [draft, setDraft] = useState(structuredClone(activity));
  const [hasInputs, setHasInputs] = useState(!!activity.inputs.length);
  const [picker, setPicker] = useState(false);
  const [create, setCreate] = useState(false);
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    const result = activitySchema.safeParse({
      ...draft,
      inputs: hasInputs ? draft.inputs : [],
    });
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Revisa la actividad.");
      return;
    }
    onSave(result.data);
  }
  function addProduct(p: Product) {
    setDraft((d) => ({
      ...d,
      inputs: d.inputs.some((i) => i.productId === p.id)
        ? d.inputs
        : [
            ...d.inputs,
            {
              productId: p.id,
              dose: p.dose ?? 0,
              unit: p.doseUnit || "cc/ha",
              basis: unitBasis(p.doseUnit || "cc/ha"),
            },
          ],
    }));
    setPicker(false);
  }
  return (
    <Sheet title={activity.name || "Nueva actividad"} onClose={onClose}>
      <form onSubmit={submit} className="field-form">
        <fieldset>
          <legend>Etapa</legend>
          <div className="choice-row">
            {phases.map((p) => (
              <button
                type="button"
                className={`choice ${draft.phase === p ? "selected" : ""}`}
                aria-pressed={draft.phase === p}
                key={p}
                onClick={() => setDraft({ ...draft, phase: p })}
              >
                <Icon
                  name={
                    p === "preparacion"
                      ? "tractor"
                      : p === "vegetativo"
                        ? "leaf"
                        : "root"
                  }
                />
                {phaseNames[p]}
              </button>
            ))}
          </div>
        </fieldset>
        <label>
          Nombre de la labor
          <input
            autoFocus
            required
            minLength={2}
            maxLength={160}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="Ej. Fertilización al suelo 1"
          />
        </label>
        {timing && (
          <TimeSelector
            value={{ day: draft.day, endDay: draft.endDay }}
            onChange={(v) => setDraft({ ...draft, day: v.day, endDay: v.endDay })}
            phase={draft.phase}
            config={config}
            activities={activities}
          />
        )}
        <details className="editor-section" open={!!draft.description}>
          <summary>Descripción</summary>
          <label>
            <span className="sr-only">Descripción breve</span>
            <input
              maxLength={500}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="Una indicación corta"
            />
          </label>
        </details>
        <details className="editor-section" open={hasInputs}>
          <summary>Insumos{draft.inputs.length ? ` (${draft.inputs.length})` : ""}</summary>
          <fieldset>
            <legend>¿Cómo se aplica?</legend>
            <div className="chip-row wrap">
              {methods.map((m) => (
                <button
                  type="button"
                  key={m}
                  className={`chip${draft.method === m ? " on" : ""}`}
                  aria-pressed={draft.method === m}
                  onClick={() => setDraft({ ...draft, method: draft.method === m ? undefined : m })}
                >
                  {methodNames[m]}
                </button>
              ))}
            </div>
            <small className="small-text">
              {isSpray(draft)
                ? "Se muestra cuánto producto va en cada estañón de 200 L."
                : "Los estañones sólo se calculan para aspersión."}
            </small>
          </fieldset>
        <fieldset>
          <legend>¿Requiere insumos?</legend>
          <div className="choice-row">
            {[false, true].map((v) => (
              <button
                type="button"
                className={`choice ${hasInputs === v ? "selected" : ""}`}
                aria-pressed={hasInputs === v}
                key={String(v)}
                onClick={() => setHasInputs(v)}
              >
                {v ? "Sí" : "No"}
              </button>
            ))}
          </div>
        </fieldset>
        {hasInputs && (
          <div className="input-list">
            {draft.inputs.map((input, index) => {
              const p = workspace.products.find(
                (p) => p.id === input.productId,
              );
              return (
                <div className="input-editor" key={input.productId}>
                  <div className="row-between">
                    <strong>{p?.name ?? "Producto histórico"}</strong>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={`Quitar ${p?.name ?? "producto"}`}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          inputs: draft.inputs.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                  <div className="form-pair">
                    <label>
                      Dosis
                      <DecimalInput
                        value={input.dose}
                        onValue={(n) =>
                          setDraft({
                            ...draft,
                            inputs: draft.inputs.map((i, k) =>
                              k === index ? { ...i, dose: n ?? 0 } : i,
                            ),
                          })
                        }
                      />
                    </label>
                    <label>
                      Unidad
                      <select
                        value={input.unit}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            inputs: draft.inputs.map((i, k) =>
                              k === index
                                ? {
                                    ...i,
                                    unit: e.target.value,
                                    basis: unitBasis(e.target.value),
                                  }
                                : i,
                            ),
                          })
                        }
                      >
                        {!doseUnits.includes(
                          input.unit as (typeof doseUnits)[number],
                        ) && <option>{input.unit}</option>}
                        {doseUnits.map((u) => (
                          <option key={u}>{u}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <SfeDoseHint product={p} dose={input.dose} unit={input.unit} />
                  {isSpray(draft) && <DoseCalculator dose={input.dose} unit={input.unit} />}
                </div>
              );
            })}
            <button
              className="button secondary"
              type="button"
              onClick={() => setPicker(true)}
            >
              <Icon name="plus" />
              Agregar insumo
            </button>
          </div>
        )}
        </details>
        {timing && (
          <details className="editor-section">
            <summary>Margen y cumplimiento</summary>
            {draft.endDay == null ? (
              <>
                <p className="small-text">
                  Días alrededor de la fecha en que la labor todavía se considera a tiempo.
                </p>
                <div className="form-pair">
                  <label>
                    Puede adelantarse hasta (días)
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={draft.before}
                      onChange={(e) => setDraft({ ...draft, before: Math.max(0, Number(e.target.value) || 0) })}
                    />
                  </label>
                  <label>
                    Puede atrasarse hasta (días)
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={draft.after}
                      onChange={(e) => setDraft({ ...draft, after: Math.max(0, Number(e.target.value) || 0) })}
                    />
                  </label>
                </div>
                <p className="notice">{marginSentence(draft.day, draft.before, draft.after)}</p>
              </>
            ) : (
              <p className="small-text">
                Con una ventana de días, la labor está a tiempo durante toda la ventana; después aparece como atrasada.
              </p>
            )}
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={draft.mandatory}
                onChange={(e) => setDraft({ ...draft, mandatory: e.target.checked })}
              />
              <span>
                Labor obligatoria
                <small className="small-text" style={{ display: "block" }}>
                  Si no se hace, cuenta como incumplida. Desmárcala para labores opcionales o que dependen del monitoreo.
                </small>
              </span>
            </label>
          </details>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="sticky-save">
          <button type="submit" className="full-width">
            Guardar labor
          </button>
        </div>
      </form>
      {picker && (
        <ProductPicker
          products={workspace.products}
          onPick={addProduct}
          onClose={() => setPicker(false)}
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
              addProduct(p);
              setCreate(false);
            }}
          />
        </Sheet>
      )}
    </Sheet>
  );
}
