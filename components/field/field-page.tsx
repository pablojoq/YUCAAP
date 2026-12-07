import Link from "next/link";
import { redirect } from "next/navigation";
import { loadWorkspace } from "@/lib/field/repository";
import { FieldApp } from "./field-app";
import { Icon } from "./icon";
export async function FieldPage() {
  try {
    return <FieldApp initial={await loadWorkspace()} />;
  } catch (error) {
    if (error instanceof Error && ["MEMBERSHIP", "FARM_SELECT", "FARM_REVOKED"].includes(error.message)) redirect("/bienvenida");
    if (error instanceof Error && error.message === "SESSION") redirect("/acceso");
    const migration = error instanceof Error && error.message === "MIGRATION";
    console.error("Inicio de campo", error);
    return (
      <div className="field-empty">
        <span className="empty-symbol">
          <Icon name="cloud" />
        </span>
        <h1>
          {migration
            ? "La nueva versión está preparada"
            : "No pudimos abrir tu finca"}
        </h1>
        <p>
          {migration
            ? "Falta aplicar la actualización de datos. Tus registros siguen guardados."
            : "Revisa tu conexión y vuelve a intentarlo."}
        </p>
        <Link className="button" href="/hoy">
          Volver a intentar
        </Link>
        <Link href="/offline" className="text-button">
          Ver copia del dispositivo
        </Link>
      </div>
    );
  }
}
