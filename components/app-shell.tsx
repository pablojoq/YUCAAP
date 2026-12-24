"use client";
import Link, { useFieldPath } from "./field/link";
import type { ReactNode } from "react";
import { Icon } from "./field/icon";
const links = [
  { name: "Hoy", href: "/hoy", icon: "today" },
  { name: "Finca", href: "/finca", icon: "finca" },
  { name: "Planes", href: "/planes", icon: "plan" },
];
export function AppShell({ children }: { children: ReactNode }) {
  const path = useFieldPath();
  return (
    <div className="field-app">
      <header className="app-header">
        <Link href="/hoy" className="brand">
          <span className="brand-symbol">
            <Icon name="leaf" />
          </span>
          <span>
            Yuca<span className="brand-light">App</span>
          </span>
        </Link>
        <span className="brand-caption">Cada labor cuenta.</span>
        <nav className="desktop-navigation" aria-label="Navegación principal">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={path.startsWith(l.href) ? "page" : undefined}
            >
              <Icon name={l.icon} />
              {l.name}
            </Link>
          ))}
        </nav>
      </header>
      <main id="main-content" className="field-main">
        {children}
      </main>
      <nav
        className="bottom-navigation"
        aria-label="Navegación principal móvil"
      >
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={path.startsWith(l.href) ? "page" : undefined}
          >
            <Icon name={l.icon} />
            <span>{l.name}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
