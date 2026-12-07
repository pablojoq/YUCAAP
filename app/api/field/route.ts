import { NextResponse } from "next/server";
import { serverSupabase } from "@/lib/supabase/server";
import { loadWorkspace } from "@/lib/field/repository";
import {
  applyCommand,
  commandSchema,
  plannedQuantity,
} from "@/lib/field/domain";

export async function GET() {
  try {
    return NextResponse.json(await loadWorkspace(), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Campo", error);
    return NextResponse.json(
      { error: "No pudimos cargar tu finca. Revisa tu conexión." },
      { status: 503 },
    );
  }
}
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return NextResponse.json(
      { error: "Vuelve a abrir la aplicación." },
      { status: 403 },
    );
  const parsed = commandSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Revisa los datos." },
      { status: 400 },
    );
  try {
    const workspace = await loadWorkspace();
    if(request.headers.get("x-yuca-farm") !== workspace.organizationId) return NextResponse.json({error:"La finca activa cambió o ya no tienes acceso. Abre la finca correcta antes de enviar tus registros."},{status:403});
    if (workspace.demo)
      return NextResponse.json(
        { error: "La demostración se guarda en este dispositivo." },
        { status: 400 },
      );
    const command = parsed.data;
    const db = await serverSupabase();
    const { data: previous } = await db
      .from("operaciones_campo")
      .select("resultado")
      .eq("id", command.clientId)
      .eq("organizacion_id", workspace.organizationId)
      .maybeSingle();
    if (previous) return NextResponse.json(previous.resultado);
    const next = applyCommand(workspace, command);
    let payload: unknown = command;
    if (command.type === "createLot") {
      const lot = next.lots.find((l) => l.id === command.clientId)!;
      payload = {
        ...command,
        lotSnapshot: {
          ...lot,
          activities: lot.activities.map((a) => ({
            ...a,
            quantities: a.inputs.flatMap((i) => {
              const q = plannedQuantity(i, a, lot);
              return q
                ? [{ ...q, productId: i.productId, basis: i.basis }]
                : [];
            }),
          })),
        },
      };
    }
    const { data, error } = await db.rpc("operar_campo", {
      org: workspace.organizationId,
      command: payload,
    });
    if (error) {
      console.error("Operación de campo", error);
      return NextResponse.json(
        {
          error:
            "No pudimos guardar el cambio. Actualiza la pantalla e inténtalo de nuevo.",
        },
        { status: 409 },
      );
    }
    return NextResponse.json(data);
  } catch (error) {
    console.error("Operación de campo", error);
    const known =
      error instanceof Error &&
      !["CONNECTION", "MIGRATION", "SESSION", "MEMBERSHIP", "FARM_SELECT", "FARM_REVOKED"].includes(
        error.message,
      );
    return NextResponse.json(
      {
        error: known
          ? (error as Error).message
          : "No pudimos guardar. Revisa tu conexión e inicia sesión nuevamente.",
      },
      { status: 409 },
    );
  }
}
