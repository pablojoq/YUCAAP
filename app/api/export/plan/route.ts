import { NextResponse } from "next/server";
import { demoActivities } from "@/lib/demo-data";
import { situation } from "@/lib/domain/schedule";
import { createCsv, createXlsx } from "@/lib/export/xlsx";

export async function GET(request: Request) {
  const format = new URL(request.url).searchParams.get("format") ?? "csv";
  const rows = demoActivities.map((item) => ({
    codigo: item.code,
    actividad: item.name,
    fecha_objetivo_original: item.originalDate,
    fecha_programada: item.scheduledDate,
    fecha_real: item.execution?.date ?? "",
    resultado: item.execution?.outcome ?? "",
    estado: situation(item, new Date("2026-07-27T18:00:00Z")),
    registro_directo: item.execution?.direct ?? "",
    registro_completo: item.execution?.complete ?? "",
  }));

  if (format === "xlsx") {
    const body = createXlsx(rows);
    return new NextResponse(body, {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": 'attachment; filename="yuca-plan-vs-real.xlsx"',
      },
    });
  }

  return new NextResponse(`\uFEFF${createCsv(rows)}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="yuca-plan-vs-real.csv"',
    },
  });
}
