export const metadata = { title: "Costos" };

export default function CostsPage() {
  return (
    <div className="content">
      <div className="page-head"><div><span className="eyebrow">Solo propietario</span><h1>Costos reconciliables</h1><p className="subtitle">Los montos estimados y por confirmar nunca se mezclan con el total real.</p></div><button>＋ Nuevo gasto</button></div>
      <div className="grid metrics">
        <article className="card metric good"><small>Confirmado</small><div className="value">₡312.400</div></article>
        <article className="card metric warn"><small>Estimado</small><div className="value">₡28.500</div></article>
        <article className="card metric danger"><small>Por confirmar</small><div className="value">3 ítems</div></article>
        <article className="card metric"><small>Costo por planta</small><div className="value">₡85,92</div><small>Base teórica</small></article>
      </div>
      <section className="card section">
        <div className="section-title"><h2>Contrato preparación de terreno</h2><span className="pill green">Cuadra ₡70.000</span></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Actividad</th><th>Categoría</th><th>Asignación</th><th>Estado</th></tr></thead>
          <tbody>
            <tr><td>Rastra · 2 pases</td><td>Maquinaria</td><td>₡23.333</td><td><span className="pill green">Real</span></td></tr>
            <tr><td>Subsolado</td><td>Maquinaria</td><td>₡23.333</td><td><span className="pill green">Real</span></td></tr>
            <tr><td>Encamado</td><td>Maquinaria</td><td>₡23.334</td><td><span className="pill green">Real</span></td></tr>
          </tbody>
        </table></div>
      </section>
    </div>
  );
}
