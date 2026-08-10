"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CatalogProduct } from "@/lib/data";

type FormState = {
  id?: string; name: string; category: string; ingredient: string; formulation: string;
  applicationUnit: "g" | "kg" | "ml" | "cc" | "L"; state: "activo" | "descontinuado";
  purchaseQuantity: string; purchaseUnit: "g" | "kg" | "ml" | "cc" | "L" | "unidad"; purchasePrice: string;
};

const emptyForm: FormState = {
  name: "", category: "", ingredient: "", formulation: "", applicationUnit: "cc", state: "activo",
  purchaseQuantity: "", purchaseUnit: "L", purchasePrice: "",
};

export function ProductCatalog({ products }: { products: CatalogProduct[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  function edit(product: CatalogProduct) {
    setForm({
      id: product.id, name: product.name, category: product.category, ingredient: product.ingredient ?? "",
      formulation: product.formulation ?? "", applicationUnit: product.applicationUnit,
      state: product.state === "Activo" ? "activo" : "descontinuado",
      purchaseQuantity: product.purchaseQuantity?.toString() ?? "",
      purchaseUnit: product.purchaseUnit ?? (product.applicationUnit === "ml" ? "L" : "kg"),
      purchasePrice: product.purchasePrice?.toString() ?? "",
    });
    setMessage("");
  }

  async function save() {
    if (!form) return;
    setSaving(true); setMessage("");
    const response = await fetch("/api/products", {
      method: form.id ? "PATCH" : "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...form,
        purchaseQuantity: form.purchaseQuantity === "" ? undefined : Number(form.purchaseQuantity),
        purchasePrice: form.purchasePrice === "" ? undefined : Number(form.purchasePrice),
        purchaseUnit: form.purchaseQuantity === "" && form.purchasePrice === "" ? undefined : form.purchaseUnit,
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      setMessage(result.error ?? "No se pudo guardar el producto.");
      setSaving(false);
      return;
    }
    setForm(null); setSaving(false); setMessage("Producto guardado correctamente."); router.refresh();
  }

  async function archive(product: CatalogProduct) {
    if (!window.confirm(`¿Retirar ${product.name} del catálogo? Ya no podrá escogerse en registros nuevos, pero su historial se conservará.`)) return;
    setSaving(true); setMessage("");
    try {
      const response = await fetch(`/api/products?id=${encodeURIComponent(product.id)}`, { method: "DELETE" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage(result.error ?? "No se pudo retirar el producto.");
        return;
      }
      if (form?.id === product.id) setForm(null);
      setMessage(`${product.name} fue retirado del catálogo. Su historial permanece disponible.`);
      router.refresh();
    } catch {
      setMessage("No se pudo retirar el producto. Revisa la conexión e inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="page-head">
      <div><span className="eyebrow">Catálogo agronómico</span><h1>Productos y recetas</h1><p className="subtitle">La dosis se define por actividad. Un precio por presentación permite calcular automáticamente lo realmente usado.</p></div>
      <button type="button" onClick={() => { setForm({ ...emptyForm }); setMessage(""); }}>+ Nuevo producto</button>
    </div>

    {message ? <div className="notice" role="status">{message}</div> : null}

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
      <div className="simple-price-entry">
        <div><strong>Último precio pagado</strong><p className="muted">Opcional. Se guarda en el historial y la app lo aplica a las cantidades realmente utilizadas.</p></div>
        <div className="form-grid compact-fields">
          <label>Presentación comprada<input type="number" min="0.001" step="0.001" value={form.purchaseQuantity} onChange={(event) => setForm({ ...form, purchaseQuantity: event.target.value })} placeholder="Ej. 1" /></label>
          <label>Unidad<select value={form.purchaseUnit} onChange={(event) => setForm({ ...form, purchaseUnit: event.target.value as FormState["purchaseUnit"] })}><option>g</option><option>kg</option><option>ml</option><option>cc</option><option>L</option><option>unidad</option></select></label>
          <label>Precio total (₡)<input type="number" min="0" step="1" value={form.purchasePrice} onChange={(event) => setForm({ ...form, purchasePrice: event.target.value })} placeholder="Ej. 18500" /></label>
        </div>
      </div>
      <div className="form-actions"><button className="button ghost" type="button" onClick={() => setForm(null)}>Cancelar</button><button type="button" disabled={saving} onClick={save}>{saving ? "Guardando…" : "Guardar producto"}</button></div>
    </section> : null}

    <div className="table-wrap section"><table>
      <thead><tr><th>Producto</th><th>Categoría</th><th>Uso en el programa</th><th>Precio</th><th>Estado</th><th></th></tr></thead>
      <tbody>{products.map((product) => <tr key={product.id}>
        <td><strong>{product.name}</strong>{product.ingredient ? <><br /><small className="muted">{product.ingredient}</small></> : null}</td>
        <td>{product.category}</td>
        <td>{product.dose}<br /><small className="muted">{product.recipeCount ? "Calculada para cada lote" : "Sin receta base"}</small></td>
        <td>{product.price}<br /><small className="muted">{product.purchasePrice == null ? "Sin precio confirmado" : "Última compra registrada"}</small></td>
        <td><span className={`pill ${product.state === "Activo" ? "green" : "gray"}`}>{product.state}</span></td>
        <td><div className="table-actions"><button className="button ghost compact-button" type="button" disabled={saving} onClick={() => edit(product)}>Editar</button><button className="button ghost compact-button danger-action" type="button" disabled={saving} onClick={() => archive(product)}>Retirar</button></div></td>
      </tr>)}</tbody>
    </table></div>
    <div className="notice section">Retirar un producto lo oculta de nuevas selecciones sin borrar su historial. Las dosis del programa se administran por actividad.</div>
  </>;
}
