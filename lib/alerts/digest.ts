// Resumen semanal de labores pendientes (decisión del 26 dic 2026):
// un correo por persona, sólo si hay algo pendiente; si no, no se envía nada.
import { addDays, daysBetween } from "@/lib/domain/schedule";

export type DigestActivity = {
  name: string;
  lotName: string;
  scheduled: string; // fecha programada vigente (YYYY-MM-DD)
  windowAfter: number; // días de tolerancia después de la fecha programada
  executed: boolean;
  decision: string;
  archived: boolean; // actividad o lote archivado
};
export type DigestItem = { name: string; lotName: string; date: string; days: number };
export type Digest = { overdue: DigestItem[]; olderCount: number; upcoming: DigestItem[] };

const RECENT_DAYS = 30;
const AHEAD_DAYS = 7;

export function buildDigest(activities: DigestActivity[], today: string): Digest | null {
  const overdue: DigestItem[] = [];
  const upcoming: DigestItem[] = [];
  let olderCount = 0;
  const horizon = addDays(today, AHEAD_DAYS - 1);
  const todayDate = new Date(`${today}T12:00:00Z`);
  for (const a of activities) {
    if (a.executed || a.archived || a.decision !== "ninguna") continue;
    const end = addDays(a.scheduled, Math.max(0, a.windowAfter));
    if (end < today) {
      const days = daysBetween(end, todayDate);
      if (days <= RECENT_DAYS) overdue.push({ name: a.name, lotName: a.lotName, date: end, days });
      else olderCount += 1;
    } else if (a.scheduled <= horizon) {
      upcoming.push({ name: a.name, lotName: a.lotName, date: a.scheduled, days: daysBetween(today, new Date(`${a.scheduled}T12:00:00Z`)) });
    }
  }
  if (!overdue.length && !upcoming.length && !olderCount) return null;
  overdue.sort((x, y) => y.days - x.days || x.lotName.localeCompare(y.lotName, "es"));
  upcoming.sort((x, y) => x.date.localeCompare(y.date) || x.lotName.localeCompare(y.lotName, "es"));
  return { overdue, olderCount, upcoming };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const when = (days: number) =>
  days <= 0 ? "hoy o ya en su ventana" : days === 1 ? "mañana" : `en ${days} días`;

export function digestEmail(d: Digest, appUrl: string) {
  const pending = d.overdue.length + d.olderCount;
  const parts = [
    d.upcoming.length ? plural(d.upcoming.length, "para esta semana", "para esta semana") : "",
    pending ? plural(pending, "atrasada", "atrasadas") : "",
  ].filter(Boolean);
  const subject = `YucaApp · ${parts.join(", ")}`;
  const lines: string[] = ["Resumen semanal de labores en YucaApp.", ""];
  if (d.upcoming.length) {
    lines.push("ESTA SEMANA");
    for (const i of d.upcoming) lines.push(`· ${i.lotName} · ${i.name} (${when(i.days)})`);
    lines.push("");
  }
  if (d.overdue.length) {
    lines.push("ATRASADAS");
    for (const i of d.overdue) lines.push(`· ${i.lotName} · ${i.name} (venció hace ${plural(i.days, "día", "días")})`);
    lines.push("");
  }
  if (d.olderCount)
    lines.push(`Además, ${plural(d.olderCount, "labor lleva", "labores llevan")} más de 30 días vencida(s) sin registrar.`, "");
  lines.push(`Registrar o revisar: ${appUrl.replace(/\/$/, "")}/hoy`);
  return { subject, text: lines.join("\n") };
}
