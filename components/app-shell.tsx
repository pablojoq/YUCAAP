import Link from "next/link";
import type { ReactNode } from "react";

const links = [
  ["Hoy", "/hoy", "H"],
  ["Lotes", "/lotes", "L"],
  ["Panel", "/panel", "P"],
  ["Productos", "/productos", "I"],
  ["Costos", "/costos", "₡"],
  ["Pendientes", "/pendientes", "!"],
];

export function AppShell({ children }: { children: ReactNode }) {
  const connected = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/hoy" className="brand">
          <span className="brand-mark">Y</span>
          <span><strong>YucaApp</strong><small>Operación de campo</small></span>
        </Link>
        <nav className="nav" aria-label="Navegación principal">
          {links.map(([label, href, icon]) => <Link href={href} key={href}><span className="nav-icon" aria-hidden>{icon}</span>{label}</Link>)}
        </nav>
        <div className="user-card"><strong>Mi organización</strong><br /><small>Cuenta y acceso</small></div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="context"><span className="status-dot" /><strong>Operación agrícola</strong><span className="muted">· todos los lotes</span></div>
          <span className={`pill ${connected ? "green" : "amber"}`}>{connected ? "Datos centralizados" : "Datos de demostración"}</span>
        </header>
        {children}
      </main>
      <nav className="mobile-nav" aria-label="Navegación móvil">
        {links.slice(0, 5).map(([label, href, icon]) => <Link href={href} key={href}><span aria-hidden>{icon}</span>{label}</Link>)}
      </nav>
    </div>
  );
}
