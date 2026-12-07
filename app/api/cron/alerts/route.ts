import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { Resend } from "resend";

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) {
    return NextResponse.json({ error: "Integración no configurada." }, { status: 503 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data: overdue, error } = await supabase
    .from("actividades_planificadas")
    .select("id, organizacion_id, lote_id, codigo, nombre, fecha_programada, ventana_max_dias, lotes(codigo)")
    .is("eliminado_en", null)
    .eq("decision", "ninguna")
    .or(`ultimo_recordatorio_en.is.null,ultimo_recordatorio_en.lt.${sevenDaysAgo}`);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const resend = new Resend(process.env.RESEND_API_KEY);
  let sent = 0;
  for (const activity of overdue ?? []) {
    const due = new Date(`${activity.fecha_programada}T12:00:00Z`);
    due.setUTCDate(due.getUTCDate() + activity.ventana_max_dias);
    if (due >= new Date()) continue;

    const { data: members } = await supabase
      .from("miembros_organizacion")
      .select("usuario_id")
      .eq("organizacion_id", activity.organizacion_id)
      .eq("activo", true);
    for (const member of members ?? []) {
      const { data: user } = await supabase.auth.admin.getUserById(member.usuario_id);
      if (!user.user?.email) continue;
      await resend.emails.send({
        from: process.env.ALERT_FROM_EMAIL!,
        to: user.user.email,
        subject: `${(activity.lotes as unknown as { codigo: string })?.codigo ?? "Lote"} · labor vencida`,
        text: `${activity.codigo} · ${activity.nombre}\nLa ventana terminó el ${due.toISOString().slice(0, 10)}.\n\nRegistrar: ${process.env.NEXT_PUBLIC_APP_URL}/lotes/${activity.lote_id}/ejecucion/rapido?actividad=${activity.id}`,
      });
      sent += 1;
    }
    await supabase.from("actividades_planificadas").update({ ultimo_recordatorio_en: new Date().toISOString() }).eq("id", activity.id);
  }
  return NextResponse.json({ activities: overdue?.length ?? 0, emails: sent });
}
