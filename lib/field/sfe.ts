// Catálogo SFE de referencia (migración 0010). Las dosis del SFE son texto documental:
// aquí sólo se leen para sugerir; la aplicación nunca las aplica sola.

export type CatalogSituation = "activo" | "revisar" | "cancelado" | "candidato";
export type CatalogEntry = {
  id: string;
  situacion: CatalogSituation;
  registro?: string;
  marca: string;
  empresa?: string;
  categoria?: string;
  clase?: string;
  ingredientes?: string;
  composicion?: string;
  dosisLiteral?: string;
  dosisEtiqueta?: string;
  metodoEtiqueta?: string;
  intervalo?: string;
  carencia?: string;
  reingreso?: string;
  estadoSfe?: string;
  vencimiento?: string;
  evidencia?: string;
  nota?: string;
  urlSfe?: string;
  urlEtiqueta?: string;
  alcance?: string;
};

export type SfeDose = {
  min: number;
  max: number;
  unit: "L/ha" | "kg/ha" | "ml/ha" | "cc/ha" | "g/ha" | "g/planta" | "L/200L" | "g/200L";
  perYear: boolean;
  water?: string;
};

const strip = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*\/\s*/g, "/")
    .replace(/\s+/g, " ")
    .trim();

// [patrón de unidad, unidad de la app, factor]
const UNITS: [RegExp, SfeDose["unit"], number][] = [
  [/^(litros?|lts?|l)\/(hectarea|ha)\b/, "L/ha", 1],
  [/^(kilogramos?|kgs?)\/(hectarea|ha)\b/, "kg/ha", 1],
  [/^cc\/(hectarea|ha)\b/, "cc/ha", 1],
  [/^(mililitros?|militros?|ml)\/(hectarea|ha)\b/, "ml/ha", 1],
  [/^(gramos?|g|grs?)\/(hectarea|ha)\b/, "g/ha", 1],
  [/^(gramos?|g|grs?)\/planta\b/, "g/planta", 1],
  [/^(litros?|l)\/200 ?(l|litros)\b/, "L/200L", 1],
  [/^(kilogramos?|kg)\/200 ?(l|litros)\b/, "g/200L", 1000],
  [/^(gramos?|g)\/200 ?(l|litros)\b/, "g/200L", 1],
  [/^(mililitros?|ml)\/200 ?(l|litros)\b/, "L/200L", 1 / 1000],
  [/^(mililitros?|ml)\/100 ?(l|litros)\b/, "L/200L", 2 / 1000],
  [/^(mililitros?|ml)\/(litro|l)\b/, "L/200L", 200 / 1000],
  [/^(gramos?|g)\/(litro|l)\b/, "g/200L", 200],
];

const round = (n: number) => Math.round(n * 1000) / 1000;

/** Lee «1-2 Litros/Hectárea», «30 a 1000 Kilogramos/Hectárea/año», «150-300 ml/100 L agua». */
export function parseSfeDose(literal?: string | null): SfeDose | null {
  if (!literal) return null;
  const text = strip(literal).replace(/(\d),(\d)/g, "$1.$2");
  const m = text.match(/^(\d+(?:\.\d+)?)\s*(?:(?:-|–|a)\s*(\d+(?:\.\d+)?))?\s*(.+)$/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  let rest = m[3].trim();
  for (const [pattern, unit, factor] of UNITS) {
    const hit = rest.match(pattern);
    if (!hit) continue;
    rest = rest.slice(hit[0].length);
    const perYear = /^\/(ano|anual)\b/.test(rest);
    if (perYear) rest = rest.replace(/^\/(ano|anual)\b/, "");
    const water = rest.match(/(\d+)\s*(l|litros)\b/);
    if (rest.replace(/[\s/]|(de )?agua|\d+\s*(l|litros)\b/g, "").length) return null;
    if (!(a >= 0 && b >= a)) return null;
    return {
      min: round(a * factor),
      max: round(b * factor),
      unit,
      perYear,
      ...(water ? { water: `${water[1]} L de agua` } : {}),
    };
  }
  return null;
}

export function formatSfeDose(d: SfeDose) {
  const n = (x: number) => x.toLocaleString("es-CR");
  const range = d.min === d.max ? n(d.min) : `${n(d.min)}–${n(d.max)}`;
  return `${range} ${d.unit}${d.perYear ? " al año" : ""}${d.water ? ` (en ${d.water})` : ""}`;
}

// Equivalencias entre unidades que la app considera comparables.
const SAME: Record<string, [string, number]> = {
  "cc/ha": ["ml/ha", 1],
  "ml/ha": ["ml/ha", 1],
  "L/ha": ["ml/ha", 1000],
  "g/ha": ["g/ha", 1],
  "kg/ha": ["g/ha", 1000],
  "g/planta": ["g/planta", 1],
  "L/200L": ["L/200L", 1],
  "g/200L": ["g/200L", 1],
};

/** Compara una dosis del plan con la ficha. null si no son comparables. */
export function compareDose(dose: number | undefined, unit: string, ref: SfeDose | null) {
  if (dose == null || !ref || ref.perYear) return null;
  const a = SAME[unit];
  const b = SAME[ref.unit];
  if (!a || !b || a[0] !== b[0]) return null;
  const value = dose * a[1];
  const min = ref.min * b[1];
  const max = ref.max * b[1];
  if (value < min * 0.999) return "debajo" as const;
  if (value > max * 1.001) return "encima" as const;
  return "dentro" as const;
}

export const situationText: Record<CatalogSituation, string> = {
  activo: "Registrado para yuca en el SFE",
  revisar: "Registro por aclarar (vigencia o restricción)",
  cancelado: "Registro cancelado o suspendido",
  candidato: "Registro de grupo: aplicabilidad a yuca pendiente",
};

export function evidenceText(e?: string) {
  if (e === "A") return "Evidencia A: dosis conciliada con la etiqueta";
  if (e === "B") return "Evidencia B: ficha SFE, etiqueta no verificada";
  if (e === "D") return "Evidencia D: requiere aclaración";
  if (e === "E") return "Evidencia E: excluido";
  return "";
}

/** Categoría de la app a partir de la ficha. */
export function appCategory(entry: CatalogEntry) {
  const c = `${entry.categoria ?? ""} ${entry.clase ?? ""}`.toLowerCase();
  if (/herbicida/.test(c)) return "Herbicida";
  if (/insecticida|nematicida/.test(c)) return "Insecticida";
  if (/fungicida/.test(c)) return "Fungicida";
  if (/rodenticida/.test(c)) return "Rodenticida";
  if (/coadyuvante/.test(c)) return "Coadyuvante";
  if (/bioestimulante/.test(c)) return "Bioestimulante";
  if (/enmienda|acondicionador|mejorador/.test(c)) return "Enmienda";
  if (/fertilizante/.test(c)) return "Fertilizante";
  return entry.categoria || "Insumo";
}

/** Unidad física base para el producto de la finca según la unidad de dosis. */
export function baseUnitFor(unit: SfeDose["unit"]) {
  return unit === "L/ha" || unit === "L/200L" ? "L" : unit === "ml/ha" ? "ml" : unit === "cc/ha" ? "cc" : unit === "kg/ha" ? "kg" : "g";
}

export function catalogFromRow(r: Record<string, unknown>): CatalogEntry {
  const t = (k: string) => (r[k] == null || r[k] === "" ? undefined : String(r[k]));
  return {
    id: String(r.id),
    situacion: String(r.situacion) as CatalogSituation,
    registro: t("registro"),
    marca: String(r.marca ?? ""),
    empresa: t("empresa"),
    categoria: t("categoria"),
    clase: t("clase"),
    ingredientes: t("ingredientes"),
    composicion: t("composicion"),
    dosisLiteral: t("dosis_literal"),
    dosisEtiqueta: t("dosis_etiqueta"),
    metodoEtiqueta: t("metodo_etiqueta"),
    intervalo: t("intervalo"),
    carencia: t("carencia"),
    reingreso: t("reingreso"),
    estadoSfe: t("estado_sfe"),
    vencimiento: t("vencimiento"),
    evidencia: t("evidencia"),
    nota: t("nota"),
    urlSfe: t("url_sfe"),
    urlEtiqueta: t("url_etiqueta"),
    alcance: t("alcance"),
  };
}

/** Dosis de referencia: la de etiqueta conciliada si existe, si no la de la ficha SFE. */
export function referenceDose(entry?: CatalogEntry) {
  if (!entry) return null;
  return parseSfeDose(entry.dosisEtiqueta) ?? parseSfeDose(entry.dosisLiteral);
}
