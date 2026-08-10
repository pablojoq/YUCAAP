"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CatalogProduct } from "@/lib/data";

type FormState = {
  id?: string; name: string; category: string; ingredient: string; formulation: string;
  applicationUnit: "g" | "kg" | "ml" | "cc" | "L"; state: "activo" | "descontinuado";
};

const emptyForm: FormState = { name: "", category: "", ingredient: "", formulation: "", applicationUnit: "cc", state: "activo" };

export function ProductCatalog({ products }: { products: CatalogProduct[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  function edit(product: CatalogProduct) {
    setForm({ id: product.id, name: product.name, category: product.category, ingredient: product.ingredient ?? "", formulation: product.formulation ?? "", applicationUnit: product.applicationUnit, state: product.state === "Activo" ? "activo" : "descontinuado" });
    setMessage("");
  }

  async function save() {
    if (!form) return;
    setSaving(true); setMessage("");
    const response = await fetch("/api/products", { method: form.id ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      setMessage(result.error ?? "No se pudo guardar el producto.");
      setSaving(false);
      return;
    }
    setForm(null); setSaving(false); router.refresh();
  }

  return <>
    <div className="page-head">
      <div><span className="eyebrow">Catálogo agronómico</span><h1>Productos y recetas</h1><p className="subtitle">La dosis se define por actividad. Los precios permanecen separados y por confirmar.</p></div>
      <button type="button" onClick={() => { setForm({ ...emptyForm }); setMessage(""); }}>+ Nuevo producto</button>
    </div>

    {form ? <section className="card product-editor">
      <div className="section-title"><div><span className="eyebrow">{form.id ? "Editar catálogo" : "Alta de catálogo"}</span><h2>{form.id ? form.name : "Nuevo producto"}</h2></div><button className="button ghost" type="button" onClick={() => setForm(null)}>Cerrar</button></div>
      <div className="form-grid">
        <label>Nombre comercial<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>Categoría<input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} /></label>
        <label>Ingrediente activo<input value={form.ingredient} onChange={(event) => setForm({ ...form, ingredient: event.target.value })} placeholder="Puede quedar por confirmar" /></label>
        <label>Formulación<input value={form.formulation} onChange={(event) => setForm({ ...form, formulation: event.target.value })} placeholder="SC, WG, granulado…" /></label>
        <label>Unidad usual<select value={form.applicationUnit} onChange={(event) => setForm({ ...form, applicationUnit: event.target.value as FormState["applicationUnit"] })}><option>g</option><option>kg</option><option>ml</option><option>cc</option><option>L</option></select></label>
        <label>Estado<select value={form.state} onChange={(event) => setForm({ ...form, state: event.target.value as FormState["state"] })}><option value="activo">Activo</option><option value="descontinuado">Descontinuado</option></select></label>
      </div>
      {message ? <div className="notice error-notice">{message}</div> : null}
      <div className="form-actions"><button className="button ghost" type="button" onClick={() => setForm(null)}>Cancelar</button><button type="button" disabled={saving} onClick={save}>{saving ? "Guardando…" : "Guardar producto"}</button></div>
    </section> : null}

    <div className="table-wrap section"><table>
      <thead><tr><th>Producto</th><th>Categoría</th><th>Uso en el programa</th><th>Precio</th><th>Estado</th><th></th></tr></thead>
      <tbody>{products.map((product) => <tr key={product.id}>
        <td><strong>{product.name}</strong>{product.ingredient ? <><br /><small className="muted">{product.ingredient}</small></> : null}</td>
        <td>{product.category}</td>
        <td>{product.dose}<br /><small className="muted">{product.recipeCount ? "Calculada para cada lote" : "Sin receta base"}</small></td>
        <td>{product.price}<br /><small className="muted">Sin precio confirmado</small></td>
        <td><span className={`pill ${product.state === "Activo" ? "green" : "gray"}`}>{product.state}</span></td>
        <td><button className="button ghost compact-button" type="button" onClick={() => edit(product)}>Editar</button></td>
      </tr>)}</tbody>
    </table></div>
    <div className="notice section">Modificar el catálogo no cambia los registros históricos. Las dosis del programa se administran por actividad.</div>
  </>;
}
