"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function LotTabs({ lotId }: { lotId: string }) {
  const pathname = usePathname();
  const base = `/lotes/${lotId}`;
  const tabs = [
    ["Resumen", base],
    ["Cronograma", `${base}/programa`],
    ["Registrar", `${base}/ejecucion/rapido`],
    ["Costos", `${base}/costos`],
    ["Pendientes", `${base}/pendientes`],
  ];
  return (
    <nav className="lot-tabs" aria-label="Secciones del lote">
      {tabs.map(([label, href]) => {
        const active = href === base ? pathname === base : pathname.startsWith(href);
        return <Link key={href} href={href} data-active={active}>{label}</Link>;
      })}
    </nav>
  );
}
