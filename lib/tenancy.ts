import "server-only";
import { cookies } from "next/headers";
import { serverSupabase } from "@/lib/supabase/server";
import { selectFarm } from "./auth-rules";
export async function farmContext() {
  const db = await serverSupabase();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) throw new Error("SESSION");
  const { data, error } = await db
    .from("miembros_organizacion")
    .select("organizacion_id,rol,organizaciones(nombre)")
    .eq("usuario_id", auth.user.id)
    .eq("activo", true)
    .is("eliminado_en", null)
    .order("creado_en");
  if (error) throw new Error("CONNECTION");
  const members = data ?? [];
  if (!members.length) throw new Error("MEMBERSHIP");
  const selected = (await cookies()).get("yuca-farm")?.value;
  const member = selectFarm(members, selected);
  if (!member) throw new Error(selected ? "FARM_REVOKED" : "FARM_SELECT");
  return { db, user: auth.user, member, members };
}
