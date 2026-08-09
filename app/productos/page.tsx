import { productsForOrganization } from "@/lib/data";

export const metadata = { title: "Productos" };

export default async function ProductsPage() {
  const products = await productsForOrganization();
  return (
    <div className="content">
      <div className="page-head">
        <div><span className="eyebrow">Catálogo agronómico</span><h1>Productos y recetas</h1><p className="subtitle">La dosis se define por actividad. Los precios permanecen separados y por confirmar.</p></div>
        <span className="pill green">{products.length} importados</span>
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th>Producto</th><th>Categoría</th><th>Uso en el programa</th><th>Precio</th><th>Estado</th></tr></thead>
        <tbody>{products.map((product) => <tr key={product.name}>
          <td><strong>{product.name}</strong></td>
          <td>{product.category}</td>
          <td>{product.dose}<br /><small className="muted">{product.recipeCount ? "Calculada para cada lote" : "Requiere validación"}</small></td>
          <td>{product.price}<br /><small className="muted">Sin precio confirmado</small></td>
          <td><span className={`pill ${product.state === "Activo" ? "green" : "gray"}`}>{product.state}</span></td>
        </tr>)}</tbody>
      </table></div>
      <div className="notice section">Los precios del Excel no se importaron porque todas sus filas están pendientes. Las conversiones masa↔volumen se rechazan si el producto no tiene densidad declarada.</div>
    </div>
  );
}
