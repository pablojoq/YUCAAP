import { demoProducts } from "@/lib/demo-data";

export const metadata = { title: "Productos" };

export default function ProductsPage() {
  return (
    <div className="content">
      <div className="page-head"><div><span className="eyebrow">Catálogo agronómico</span><h1>Productos y dosis</h1><p className="subtitle">Identidad, dimensión y comportamiento separados del historial real de precios.</p></div><button>＋ Producto</button></div>
      <div className="table-wrap"><table>
        <thead><tr><th>Producto</th><th>Categoría</th><th>Dosis recomendada</th><th>Último precio</th><th>Estado</th></tr></thead>
        <tbody>{demoProducts.map((product) => <tr key={product.name}><td><strong>{product.name}</strong></td><td>{product.category}</td><td>{product.dose}</td><td>{product.price}<br /><small className="muted">Precio histórico</small></td><td><span className="pill green">{product.state}</span></td></tr>)}</tbody>
      </table></div>
      <div className="notice section">Las conversiones masa↔volumen se rechazan si el producto no tiene densidad declarada.</div>
    </div>
  );
}
