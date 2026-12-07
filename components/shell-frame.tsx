"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";

export function ShellFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (
    pathname.startsWith("/acceso") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/bienvenida")
  )
    return <main>{children}</main>;
  return <AppShell>{children}</AppShell>;
}
