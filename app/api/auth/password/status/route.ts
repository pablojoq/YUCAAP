import { cookies } from "next/headers";
import { serverSupabase } from "@/lib/supabase/server";
export async function GET() {
  const db = await serverSupabase();
  const {
    data: { user },
  } = await db.auth.getUser();
  const ok =
    !!user && (await cookies()).get("yuca-password-flow")?.value === user.id;
  return Response.json(
    { ok },
    { status: ok ? 200 : 401, headers: { "Cache-Control": "no-store" } },
  );
}
