import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { agriculturalToday } from "@/lib/domain/schedule";
import { buildDigest, digestEmail, type DigestActivity } from "@/lib/alerts/digest";

// Resumen semanal (vercel.json: lunes 12:00 UTC = 06:00 Costa Rica).
// Un correo por miembro activo de cada finca, sólo si la finca tiene pendientes.
// ?dry=1 devuelve lo que se enviaría sin enviar nada.
type Row = {
  organizacion_id: string;
  nombre: string;
  fecha_programada: string;
  ventana_max_dias: number | null;
  decision: string;
  eliminado_en: string | null;
  lotes: { nombre: string; eliminado_en: string | null } | null;
  actividades_ejecutadas: { eliminado_en: string | null }[] | null;
};

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`)
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY || !process.env.ALERT_FROM_EMAIL)
    return NextResponse.json({ error: "Integración no configurada." }, { status: 503 });
  const dry = new URL(request.url).searchParams.get("dry") === "1";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("actividades_planificadas")
      .select("organizacion_id,nombre,fecha_programada,ventana_max_dias,decision,eliminado_en,lotes(nombre,eliminado_en),actividades_ejecutadas(eliminado_en)")
      .is("eliminado_en", null)
      .order("id")
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    rows.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < 1000) break;
  }

  const byFarm = new Map<string, DigestActivity[]>();
  for (const r of rows) {
    const list = byFarm.get(r.organizacion_id) ?? [];
    list.push({
      name: r.nombre,
      lotName: r.lotes?.nombre ?? "Lote",
      scheduled: r.fecha_programada,
      windowAfter: r.ventana_max_dias ?? 0,
      executed: (r.actividades_ejecutadas ?? []).some((e) => !e.eliminado_en),
      decision: r.decision,
      archived: !!r.eliminado_en || !!r.lotes?.eliminado_en,
    });
    byFarm.set(r.organizacion_id, list);
  }

  const today = agriculturalToday().toISOString().slice(0, 10);
  const resend = new Resend(process.env.RESEND_API_KEY);
  const emails = new Map<string, string | null>();
  const report: { farm: string; recipients: number; subject: string }[] = [];
  let sent = 0;
  for (const [farm, activities] of byFarm) {
    const digest = buildDigest(activities, today);
    if (!digest) continue;
    const mail = digestEmail(digest, appUrl);
    const { data: members } = await supabase
      .from("miembros_organizacion")
      .select("usuario_id")
      .eq("organizacion_id", farm)
      .eq("activo", true)
      .is("eliminado_en", null);
    let recipients = 0;
    for (const m of members ?? []) {
      if (!emails.has(m.usuario_id)) {
        const { data } = await supabase.auth.admin.getUserById(m.usuario_id);
        emails.set(m.usuario_id, data.user?.email ?? null);
      }
      const to = emails.get(m.usuario_id);
      if (!to) continue;
      recipients += 1;
      if (dry) continue;
      const { error } = await resend.emails.send({ from: process.env.ALERT_FROM_EMAIL, to, subject: mail.subject, text: mail.text });
      if (error) console.error("Resumen semanal", farm, error.name);
      else sent += 1;
    }
    report.push({ farm, recipients, subject: mail.subject });
  }
  return NextResponse.json({ today, dry, farms: report, emails: sent });
}
