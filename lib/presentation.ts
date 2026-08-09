import type { ActivitySituation } from "@/lib/domain/types";

const dateFormatter = new Intl.DateTimeFormat("es-CR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const shortDateFormatter = new Intl.DateTimeFormat("es-CR", {
  day: "2-digit",
  month: "short",
  timeZone: "UTC",
});

export function formatDate(isoDate: string) {
  return dateFormatter.format(new Date(`${isoDate}T12:00:00Z`));
}

export function formatShortDate(isoDate: string) {
  return shortDateFormatter.format(new Date(`${isoDate}T12:00:00Z`));
}

export function ddsLabel(offset?: number) {
  if (offset == null) return "Sin DDS";
  if (offset === 0) return "D0";
  return offset > 0 ? `D+${offset}` : `D${offset}`;
}

export const situationLabels: Record<ActivitySituation, string> = {
  programada: "Programada",
  en_ventana: "En ventana",
  pendiente_decision: "Decisión pendiente",
  atrasada: "Vencida",
  ejecutada: "Ejecutada",
  parcial: "Parcial",
  cancelada: "Cancelada",
  no_requerida: "No requerida",
};

export function situationTone(state: ActivitySituation) {
  if (state === "atrasada") return "red";
  if (state === "parcial" || state === "pendiente_decision" || state === "en_ventana") return "amber";
  if (state === "ejecutada" || state === "no_requerida") return "green";
  return "gray";
}
