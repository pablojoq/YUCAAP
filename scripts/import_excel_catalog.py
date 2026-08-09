"""Importa productos y recetas de la base operativa de yuca.

Por defecto solo muestra una vista previa. Use --apply para escribir en Supabase.
Requiere openpyxl en PYTHONPATH y las credenciales de .env.local.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

try:
    import openpyxl
except ImportError as exc:
    raise SystemExit("Falta openpyxl. Configure PYTHONPATH=.tools/pydeps") from exc


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WORKBOOK = Path.home() / "Downloads" / "Base_Operativa_Yuca_29_Actividades.xlsx"


def plain(value: object) -> str:
    text = str(value or "").strip().lower()
    return "".join(char for char in unicodedata.normalize("NFD", text) if unicodedata.category(char) != "Mn")


def rows(sheet):
    headers = [cell.value for cell in sheet[4]]
    return [
        dict(zip(headers, values))
        for values in sheet.iter_rows(min_row=5, values_only=True)
        if any(value is not None for value in values)
    ]


def read_env() -> dict[str, str]:
    result = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            result[key] = value
    return result


class SupabaseRest:
    def __init__(self, url: str, key: str):
        self.base = f"{url.rstrip('/')}/rest/v1"
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}

    def request(self, method: str, table: str, query=None, body=None, prefer=None):
        address = f"{self.base}/{table}"
        if query:
            address += "?" + urlencode(query, safe="(),.*")
        headers = dict(self.headers)
        if prefer:
            headers["Prefer"] = prefer
        payload = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        try:
            with urlopen(Request(address, data=payload, headers=headers, method=method), timeout=45) as response:
                content = response.read()
                return json.loads(content) if content else None
        except HTTPError as error:
            detail = error.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Supabase {method} {table}: {error.code} {detail}") from error

    def get(self, table: str, **query):
        return self.request("GET", table, query=query) or []

    def post(self, table: str, body, on_conflict=None):
        query = {"on_conflict": on_conflict} if on_conflict else None
        return self.request("POST", table, query=query, body=body, prefer="resolution=merge-duplicates,return=representation") or []

    def patch(self, table: str, row_id: str, body):
        return self.request("PATCH", table, query={"id": f"eq.{row_id}"}, body=body, prefer="return=minimal")


def product_dimension(product):
    unit = plain(product["Unidad_aplicación"])
    if unit in {"g", "kg"}:
        return "masa", "g", False
    if unit in {"cc", "ml", "l"}:
        return "volumen", "ml", False
    # El esquema actual solo admite masa/volumen. La estaca se conserva como
    # material contable en unidades; no se genera una normalización falsa.
    return "masa", "g", True


def dose_type(recipe):
    base = plain(recipe["Base_cálculo"])
    if base == "area":
        return "superficie"
    if base == "poblacion":
        return "planta"
    if base == "volumen de mezcla":
        return "concentracion_mezcla"
    return None


def volume_rules(recipes):
    result = {}
    for recipe in recipes:
        volume = recipe["Volumen_L_ha_o_mezcla"]
        if not volume:
            continue
        base = plain(recipe["Base_cálculo"])
        if base == "volumen de mezcla":
            result[recipe["Actividad_ID"]] = (float(volume), "L/mezcla")
        elif base == "area":
            result[recipe["Actividad_ID"]] = (float(volume), "L/ha")
    return result


def planned_quantity(recipe, lot, solution_volume):
    dose = float(recipe["Dosis"])
    unit_spec = str(recipe["Unidad_dosis"])
    numerator, _, denominator = unit_spec.partition("/")
    numerator = numerator.strip()
    base = plain(recipe["Base_cálculo"])
    if base == "area":
        if "ha" in plain(denominator):
            multiplier = float(lot["area_m2"]) / 10000
        else:
            match = re.search(r"([\d.,]+)\s*m(?:2|²)", plain(denominator))
            if not match:
                raise ValueError(f"Base de área no reconocida: {unit_spec}")
            multiplier = float(lot["area_m2"]) / float(match.group(1).replace(",", "."))
    elif base == "poblacion":
        multiplier = float(lot.get("plantas_reales") or lot.get("plantas_teoricas") or 0)
    elif base == "volumen de mezcla":
        match = re.search(r"([\d.,]+)\s*l", plain(denominator))
        if not match or solution_volume is None:
            raise ValueError(f"Volumen de mezcla incompleto: {unit_spec}")
        multiplier = float(solution_volume) / float(match.group(1).replace(",", "."))
    else:
        multiplier = 1
    raw = dose * multiplier
    unit = plain(numerator)
    if unit == "g" and raw >= 1000:
        return round(raw / 1000, 3), "kg", round(raw, 3), "g"
    if unit == "kg":
        return round(raw, 3), "kg", round(raw * 1000, 3), "g"
    if unit == "g":
        return round(raw, 3), "g", round(raw, 3), "g"
    if unit in {"l", "lt", "litro", "litros"}:
        return round(raw, 3), "L", round(raw * 1000, 3), "ml"
    if unit in {"cc", "ml"}:
        return round(raw, 3), "cc" if unit == "cc" else "ml", round(raw, 3), "ml"
    if unit in {"unidad", "unidades"}:
        return round(raw), "unidad", None, None
    raise ValueError(f"Unidad no reconocida: {numerator}")


def product_payload(product, organization_id):
    dimension, base_unit, workaround = product_dimension(product)
    formulation_parts = [str(product["Formulación"] or "").strip(), str(product["Concentración"] or "").strip()]
    formulation = " · ".join(part for part in formulation_parts if part and plain(part) != "por confirmar") or None
    source = {
        "producto_id": product["Producto_ID"],
        "concentracion": product["Concentración"],
        "unidad_compra": product["Unidad_compra"],
        "unidad_aplicacion": product["Unidad_aplicación"],
        "factor_conversion": product["Factor_conversión"],
        "fabricante": product["Fabricante"],
        "estado_original": product["Estado"],
        "sustituido_por": product["Sustituido_por"],
        "estado_dato": product["Estado_dato"],
        "notas": product["Notas"],
        "dimension_conteo_pendiente": workaround,
    }
    return {
        "organizacion_id": organization_id,
        "nombre_comercial": product["Nombre_comercial"],
        "categoria": product["Categoría"],
        "ingrediente_activo": product["Ingrediente_activo"],
        "formulacion": formulation,
        "dimension": dimension,
        "unidad_base": base_unit,
        "composicion_nutrientes": {"_fuente_excel": source},
        "estado": "activo" if plain(product["Estado"]) == "activo" else "descontinuado",
        "eliminado_en": None,
    }


def preview(products, recipes):
    valid = [row for row in recipes if row["Producto_ID"] and row["Dosis"] is not None]
    pending_dose = [row for row in recipes if row["Producto_ID"] and row["Dosis"] is None]
    pending_recipe = [row for row in recipes if not row["Producto_ID"] and plain(row["Base_cálculo"]) == "por definir"]
    no_product = [row for row in recipes if plain(row["Base_cálculo"]) == "sin producto"]
    print(json.dumps({
        "productos": len(products),
        "productos_activos": sum(plain(row["Estado"]) == "activo" for row in products),
        "productos_historicos_o_sustituidos": sum(plain(row["Estado"]) != "activo" for row in products),
        "lineas_receta": len(recipes),
        "recetas_importables": len(valid),
        "actividades_sin_producto": len(no_product),
        "productos_con_dosis_pendiente": [{"actividad": row["Actividad_ID"], "producto": row["Producto"]} for row in pending_dose],
        "recetas_por_definir": [row["Actividad_ID"] for row in pending_recipe],
        "precios_importables": 0,
        "advertencias": ["Estacas Valencia se conserva en unidades; el esquema aún no posee dimensión de conteo."],
    }, ensure_ascii=False, indent=2))
    return valid, pending_dose, pending_recipe


def apply_import(api, products, recipes, valid, pending_dose, pending_recipe):
    memberships = api.get("miembros_organizacion", select="organizacion_id", rol="eq.propietario", activo="eq.true", eliminado_en="is.null", limit="1")
    if not memberships:
        raise RuntimeError("No existe una membresía propietaria activa.")
    organization_id = memberships[0]["organizacion_id"]
    programs = api.get("programas_base", select="id,nombre,version", organizacion_id=f"eq.{organization_id}", cultivo="eq.yuca", activo="eq.true", eliminado_en="is.null", order="version.desc", limit="1")
    if not programs:
        raise RuntimeError("No existe programa base activo de yuca.")
    program = programs[0]
    base_activities = api.get("actividades_base", select="id,codigo", programa_id=f"eq.{program['id']}", eliminado_en="is.null", limit="200")
    activity_by_code = {row["codigo"]: row for row in base_activities}
    missing_activities = sorted({row["Actividad_ID"] for row in recipes} - set(activity_by_code))
    if missing_activities:
        raise RuntimeError(f"Actividades ausentes en Supabase: {missing_activities}")

    api.post("productos", [product_payload(row, organization_id) for row in products], "organizacion_id,nombre_comercial")
    stored_products = api.get("productos", select="id,nombre_comercial", organizacion_id=f"eq.{organization_id}", eliminado_en="is.null", limit="200")
    product_by_name = {row["nombre_comercial"]: row for row in stored_products}
    product_by_excel = {row["Producto_ID"]: product_by_name[row["Nombre_comercial"]] for row in products}

    base_links = []
    for recipe in valid:
        kind = dose_type(recipe)
        if not kind:
            raise RuntimeError(f"Base de cálculo no reconocida en {recipe['Receta_ID']}")
        base_links.append({
            "organizacion_id": organization_id,
            "actividad_base_id": activity_by_code[recipe["Actividad_ID"]]["id"],
            "producto_id": product_by_excel[recipe["Producto_ID"]]["id"],
            "dosis": float(recipe["Dosis"]),
            "dosis_unidad": recipe["Unidad_dosis"],
            "dosis_tipo": kind,
            "obligatorio": True,
            "eliminado_en": None,
        })
    api.post("actividad_base_productos", base_links, "actividad_base_id,producto_id")

    rules = volume_rules(recipes)
    for activity_code, (volume, unit) in rules.items():
        api.patch("actividades_base", activity_by_code[activity_code]["id"], {"volumen_aplicacion": volume, "volumen_aplicacion_unidad": unit})

    lots = api.get("lotes", select="id,codigo,area_m2,plantas_teoricas,plantas_reales", organizacion_id=f"eq.{organization_id}", eliminado_en="is.null", limit="200")
    planned = api.get("actividades_planificadas", select="id,lote_id,codigo,volumen_solucion_l", organizacion_id=f"eq.{organization_id}", eliminado_en="is.null", limit="1000")
    planned_by_lot_code = {(row["lote_id"], row["codigo"]): row for row in planned}
    lot_by_id = {row["id"]: row for row in lots}

    for lot in lots:
        for activity_code, (volume, unit) in rules.items():
            activity = planned_by_lot_code[(lot["id"], activity_code)]
            solution = volume * float(lot["area_m2"]) / 10000 if plain(unit) == "l/ha" else volume
            api.patch("actividades_planificadas", activity["id"], {"volumen_solucion_l": round(solution, 3)})
            activity["volumen_solucion_l"] = round(solution, 3)

    existing_rows = api.get("planificada_productos", select="id,planificada_id,producto_id", organizacion_id=f"eq.{organization_id}", eliminado_en="is.null", limit="1000")
    existing = {(row["planificada_id"], row["producto_id"]): row["id"] for row in existing_rows}
    inserts = []
    updated = 0
    for lot in lots:
        for recipe in valid:
            activity = planned_by_lot_code[(lot["id"], recipe["Actividad_ID"])]
            product_id = product_by_excel[recipe["Producto_ID"]]["id"]
            value, unit, normalized, normalized_unit = planned_quantity(recipe, lot_by_id[lot["id"]], activity.get("volumen_solucion_l"))
            payload = {
                "organizacion_id": organization_id,
                "planificada_id": activity["id"],
                "producto_id": product_id,
                "cantidad_original": value,
                "unidad_original": unit,
                "cantidad_normalizada": normalized,
                "unidad_normalizada": normalized_unit,
                "dosis_tipo": dose_type(recipe),
                "eliminado_en": None,
            }
            row_id = existing.get((activity["id"], product_id))
            if row_id:
                api.patch("planificada_productos", row_id, payload)
                updated += 1
            else:
                inserts.append(payload)
    if inserts:
        api.post("planificada_productos", inserts)

    existing_pending = api.get("pendientes", select="planificada_id,producto_id,dato_faltante", organizacion_id=f"eq.{organization_id}", eliminado_en="is.null", limit="1000")
    pending_keys = {(row["planificada_id"], row.get("producto_id"), row["dato_faltante"]) for row in existing_pending}
    pending_inserts = []
    for lot in lots:
        for recipe in pending_dose + pending_recipe:
            activity = planned_by_lot_code[(lot["id"], recipe["Actividad_ID"])]
            product_id = product_by_excel[recipe["Producto_ID"]]["id"] if recipe["Producto_ID"] else None
            field = "dosis_producto" if product_id else "receta_actividad"
            key = (activity["id"], product_id, field)
            if key in pending_keys:
                continue
            product_label = recipe["Producto"] or "producto y dosis"
            pending_inserts.append({
                "organizacion_id": organization_id,
                "lote_id": lot["id"],
                "tema": f"Confirmar {product_label} para {recipe['Task']}",
                "tipo": "agronomico",
                "dato_faltante": field,
                "prioridad": "media",
                "planificada_id": activity["id"],
                "producto_id": product_id,
                "accion_recomendada": recipe["Notas"] or "Validar la receta antes de aplicar.",
                "estado": "por_confirmar",
                "generado_automaticamente": True,
            })
    if pending_inserts:
        api.post("pendientes", pending_inserts)

    print(json.dumps({
        "aplicado": True,
        "organizacion_id": organization_id,
        "programa": f"{program['nombre']} v{program['version']}",
        "productos": len(products),
        "recetas_base": len(base_links),
        "lotes": len(lots),
        "productos_planificados_insertados": len(inserts),
        "productos_planificados_actualizados": updated,
        "pendientes_nuevos": len(pending_inserts),
    }, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--workbook", type=Path, default=DEFAULT_WORKBOOK)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if not args.workbook.exists():
        raise SystemExit(f"No existe el archivo: {args.workbook}")
    workbook = openpyxl.load_workbook(args.workbook, data_only=True)
    products = rows(workbook["Productos"])
    recipes = [row for row in rows(workbook["Recetas"]) if plain(row["Activo"]) == "si"]
    valid, pending_dose, pending_recipe = preview(products, recipes)
    if not args.apply:
        print("Vista previa únicamente. Use --apply para importar.")
        return
    env = read_env()
    url, key = env.get("NEXT_PUBLIC_SUPABASE_URL"), env.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        raise SystemExit("Faltan credenciales de Supabase en .env.local")
    apply_import(SupabaseRest(url, key), products, recipes, valid, pending_dose, pending_recipe)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise
