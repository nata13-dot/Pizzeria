export type Unit = "g" | "ml" | "pza";

export const unitNames: Record<Unit, string> = { g: "gramos", ml: "mililitros", pza: "piezas" };

/** Cantidad en milésimas para no perder exactitud (la API usa 3 decimales). */
export function toMilli(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 1000) : 0;
}

export function milliToDecimal(milli: number): string {
  return (milli / 1000).toFixed(3);
}

const number = (value: number, digits: number) => value.toLocaleString("es-MX", { maximumFractionDigits: digits });

/** "1.5 kg", "250 g", "2 L", "3 pzas". Muestra kg/L desde 1000. */
export function qty(value: string | number | null | undefined, unit: Unit): string {
  const n = toMilli(value) / 1000;
  if (unit === "pza") return `${number(n, 2)} ${Math.abs(n) === 1 ? "pza" : "pzas"}`;
  if (Math.abs(n) >= 1000) return `${number(n / 1000, 2)} ${unit === "g" ? "kg" : "L"}`;
  return `${number(n, 1)} ${unit}`;
}

/** Lee una cantidad escrita ("1.5", "1,5", "250"). Null si no es válida o es negativa. */
export function parseQtyInput(text: string): number | null {
  const clean = text.trim().replace(/\s/g, "").replace(/^(\d+),(\d+)$/, "$1.$2").replace(/,/g, "");
  if (!/^\d+(\.\d{0,3})?$/.test(clean)) return null;
  return Number(clean);
}
