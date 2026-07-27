import Link from "next/link";
import type { ReactNode } from "react";

const links = [
  ["Hoy", "/hoy", "☀"],
  ["Panel", "/panel", "▦"],
  ["Programa", "/lotes/lote-yuca-01/programa", "≡"],
  ["Productos", "/productos", "◇"],
  ["Costos", "/costos", "₡"],
  ["Pendientes", "/pendientes", "!"],
];

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/hoy" className="brand">
          <span className="brand-mark">Y</span>
          <span><strong>YucaApp</strong><small>Piloto de campo</small></span>
        </Link>
        <nav className="nav" aria-label="Navegación principal">
          {links.map(([label, href, icon]) => (
            <Link href={href} key={href}><span aria-hidden>{icon} </span>{label}</Link>
          ))}
        </nav>
        <div className="user-card">
          <strong>Andrey Orozco</strong><br />
          <small>Operador · Finca Pablo</small>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="context"><span className="status-dot" /><strong>YUCA L-01</strong><span className="muted">· DDS 64</span></div>
          <span className="pill green">Modo demostración</span>
        </header>
        {children}
      </main>
      <nav className="mobile-nav" aria-label="Navegación móvil">
        {links.slice(0, 5).map(([label, href, icon]) => (
          <Link href={href} key={href}><span aria-hidden>{icon}</span>{label}</Link>
        ))}
      </nav>
    </div>
  );
}
