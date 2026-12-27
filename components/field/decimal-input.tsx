"use client";
import { useState, type InputHTMLAttributes } from "react";

// Acepta coma o punto: el teclado decimal del iPhone en español muestra «,»
// y un <input type="number"> la rechaza.
export function parseDecimal(raw: FormDataEntryValue | string | null | undefined) {
  const text = String(raw ?? "").trim().replace(/\s/g, "").replace(",", ".");
  if (!text) return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : undefined;
}

const show = (n?: number) => (n == null || Number.isNaN(n) ? "" : String(n));
const clean = (s: string) => s.replace(/[^0-9.,]/g, "");

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "inputMode"> & {
  value?: number;
  onValue: (n: number | undefined) => void;
};

/** Campo decimal controlado que conserva lo escrito ("0,") mientras se teclea. */
export function DecimalInput({ value, onValue, ...rest }: Props) {
  const [text, setText] = useState(show(value));
  // Si el valor cambia desde fuera (p. ej. «Usar dosis»), se refleja en el mismo render.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (parseDecimal(text) !== value) setText(show(value));
  }
  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const next = clean(e.target.value);
        setText(next);
        onValue(parseDecimal(next));
      }}
    />
  );
}

/** Propiedades para un campo decimal no controlado (leído con FormData + parseDecimal). */
export const decimalField = {
  type: "text",
  inputMode: "decimal",
  autoComplete: "off",
} as const;
