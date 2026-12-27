"""Genera el SQL de importación del catálogo SFE a partir de Vista_operativa_yuca.xlsx.

Uso:  python3 -I scripts/sfe/build_import.py RUTA/Vista_operativa_yuca.xlsx CARPETA_SALIDA

Crea archivos 1_catalogo_sfe_*.sql para pegar en Supabase → SQL Editor, en orden.
Cada archivo es transaccional y repetible (inserta o actualiza por id).
Hojas: Activos_documentales (activo), Vigencia_o_restriccion (revisar),
Cancelados_suspendidos (cancelado) y Candidatos_grupo (candidato).
Las dosis se conservan como texto: la aplicación sólo las lee para sugerir, nunca autollena.
"""
import os, sys
import openpyxl

SHEETS = {
    "Activos_documentales": "activo",
    "Vigencia_o_restriccion": "revisar",
    "Cancelados_suspendidos": "cancelado",
    "Candidatos_grupo": "candidato",
}
# columna de la tabla ← columna del Excel
COLUMNS = {
    "registro": "registro_sfe", "marca": "marca", "empresa": "empresa", "categoria": "categoria",
    "clase": "clase", "ingredientes": "ingredientes_lista", "composicion": "composicion",
    "formulacion": "formulacion", "estado_fisico": "estado_fisico", "cultivo": "cultivo",
    "dosis_literal": "dosis_sfe_literal", "dosis_etiqueta": "dosis_etiqueta", "metodo_etiqueta": "metodo_etiqueta",
    "intervalo": "intervalo_ficha", "carencia": "carencia_ficha", "reingreso": "reingreso_ficha",
    "estado_sfe": "estado_sfe", "vencimiento": "vencimiento_literal", "evidencia": "evidencia",
    "criterio": "criterio_documental", "nota": "nota_revision", "url_sfe": "url_sfe",
    "url_etiqueta": "url_etiqueta", "pagina_etiqueta": "pagina_etiqueta", "fuente": "fuente",
    "leido_en": "fecha_utc", "alcance": "alcance",
}
CHUNK = 1200


def clean(v):
    if v is None:
        return None
    s = str(v).strip()
    return None if s in ("", "-", "—", "None") else s


def lit(v):
    return "null" if v is None else "'" + v.replace("'", "''") + "'"


def rows(path):
    wb = openpyxl.load_workbook(path, read_only=True)
    for sheet, situacion in SHEETS.items():
        it = wb[sheet].iter_rows(values_only=True)
        hdr = [str(h) for h in next(it)]
        for raw in it:
            r = dict(zip(hdr, raw))
            if sheet == "Candidatos_grupo":
                r["registro_sfe"] = r.get("registro")
                ident = clean(r.get("id_candidato"))
            else:
                ident = clean(r.get("id_uso"))
            if not ident:
                continue
            yield [ident, situacion] + [clean(r.get(src)) for src in COLUMNS.values()]


def main(path, out):
    os.makedirs(out, exist_ok=True)
    data = list(rows(path))
    seen, unique = set(), []
    for r in data:  # un id por fila; si se repite, gana la primera hoja (activo > revisar > …)
        if r[0] not in seen:
            seen.add(r[0])
            unique.append(r)
    cols = ["id", "situacion"] + list(COLUMNS)
    update = ", ".join(f"{c}=excluded.{c}" for c in cols[1:])
    files = []
    for n, start in enumerate(range(0, len(unique), CHUNK), 1):
        part = unique[start:start + CHUNK]
        values = ",\n".join("(" + ", ".join(lit(v) for v in r) + ")" for r in part)
        sql = (
            f"-- Catálogo SFE de yuca · parte {n} · {len(part)} filas. Requiere la migración 0010.\n"
            "begin;\n"
            f"insert into public.catalogo_sfe({', '.join(cols)}) values\n{values}\n"
            f"on conflict (id) do update set {update}, actualizado_en=now();\n"
            "commit;\n"
        )
        name = os.path.join(out, f"1_catalogo_sfe_parte_{n}.sql")
        open(name, "w", encoding="utf-8").write(sql)
        files.append((name, len(part), len(sql.encode())))
    for f in files:
        print(f"{f[0]}: {f[1]} filas, {f[2] // 1024} KB")
    print("total", len(unique), "filas")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
