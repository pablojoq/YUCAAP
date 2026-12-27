import { NextResponse } from "next/server";
import { serverSupabase } from "@/lib/supabase/server";
import { catalogFromRow, type CatalogSituation } from "@/lib/field/sfe";

const ORDER: Record<CatalogSituation, number> = { activo: 0, revisar: 1, candidato: 2, cancelado: 3 };

// Búsqueda en el catálogo SFE (0010) por marca, ingrediente, composición o registro.
export async function GET(request: Request) {
  const db = await serverSupabase();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión para continuar." }, { status: 401 });
  const raw = new URL(request.url).searchParams.get("q") ?? "";
  // Sólo letras, números y separadores simples: el filtro de PostgREST usa comas y paréntesis.
  const q = raw.normalize("NFC").replace(/[^\p{L}\p{N} .\-+/%]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json({ results: [] });
  const like = `*${q.replace(/[%*]/g, "")}*`;
  const { data, error } = await db
    .from("catalogo_sfe")
    .select("*")
    .or(`marca.ilike.${like},ingredientes.ilike.${like},composicion.ilike.${like},registro.eq.${q.replace(/\D/g, "") || "0"}`)
    .limit(40);
  if (error)
    return NextResponse.json(
      { error: error.code === "42P01" ? "Falta aplicar la migración del catálogo." : "No pudimos buscar en el catálogo." },
      { status: 503 },
    );
  const lower = q.toLocaleLowerCase();
  const results = (data ?? [])
    .map(catalogFromRow)
    .sort(
      (a, b) =>
        Number(!a.marca.toLocaleLowerCase().startsWith(lower)) - Number(!b.marca.toLocaleLowerCase().startsWith(lower)) ||
        ORDER[a.situacion] - ORDER[b.situacion] ||
        a.marca.localeCompare(b.marca, "es"),
    )
    .slice(0, 12);
  return NextResponse.json({ results }, { headers: { "Cache-Control": "private, max-age=300" } });
}
