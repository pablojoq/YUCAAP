const pending = [
  ["P-021", "Confirmar fecha de ACT-032", "Operativo", "Andrey", "41 días", "Alta"],
  ["P-024", "Completar costo de desyerba", "Financiero", "Pablo", "6 días", "Media"],
  ["P-025", "Motivo de producto no aplicado", "Fitosanitario", "Andrey", "2 días", "Media"],
  ["P-026", "Confirmar variedad del lote", "Técnico", "Pablo", "1 día", "Alta"],
];

export const metadata = { title: "Pendientes" };

export default function PendingPage() {
  return (
    <div className="content">
      <div className="page-head"><div><span className="eyebrow">Calidad del dato</span><h1>Pendientes accionables</h1><p className="subtitle">Resolver significa registrar el valor faltante y actualizar su origen en una sola operación.</p></div><button>Exportar CSV</button></div>
      <div className="table-wrap"><table>
        <thead><tr><th>Código</th><th>Dato faltante</th><th>Tipo</th><th>Responsable</th><th>Antigüedad</th><th>Prioridad</th><th></th></tr></thead>
        <tbody>{pending.map((item) => <tr key={item[0]}><td><strong>{item[0]}</strong></td><td>{item[1]}</td><td>{item[2]}</td><td>{item[3]}</td><td>{item[4]}</td><td><span className={`pill ${item[5] === "Alta" ? "red" : "amber"}`}>{item[5]}</span></td><td><button className="button ghost">Resolver</button></td></tr>)}</tbody>
      </table></div>
    </div>
  );
}
