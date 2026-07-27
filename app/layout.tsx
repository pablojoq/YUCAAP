import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegistration } from "@/components/service-worker-registration";
import { ShellFrame } from "@/components/shell-frame";
import { QueueSync } from "@/components/queue-sync";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "YucaApp", template: "%s · YucaApp" },
  description: "Planificación y seguimiento de lotes agrícolas.",
  applicationName: "YucaApp",
  appleWebApp: { capable: true, title: "YucaApp", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#0d4635" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>
        <ServiceWorkerRegistration />
        <QueueSync />
        <ShellFrame>{children}</ShellFrame>
      </body>
    </html>
  );
}
