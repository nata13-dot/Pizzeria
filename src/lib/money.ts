/**
 * Dinero en centavos enteros. La API manda montos como texto decimal ("189.00");
 * nunca se suman flotantes para no perder exactitud.
 */
export type Cents = number;

export function toCents(value: string | number | null | undefined): Cents {
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return Math.round(value * 100);
  const text = value.trim();
  const match = /^(-)?(\d+)(?:\.(\d{1,}))?$/.exec(text);
  if (!match) return 0;
  const [, sign, whole, fraction = ""] = match;
  const cents = Number(whole) * 100 + Number((fraction + "00").slice(0, 2)) + (Number(fraction[2] ?? 0) >= 5 ? 1 : 0);
  return sign ? -cents : cents;
}

/** Centavos → texto decimal para mandar a la API ("254.50"). */
export function centsToDecimal(cents: Cents): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const formatter = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "$1,254.50". Acepta centavos (number) o el texto decimal de la API. */
export function money(value: Cents | string | null | undefined): string {
  const cents = typeof value === "number" ? value : toCents(value);
  return formatter.format(cents / 100);
}

/**
 * Interpreta lo que escribe una persona: "1,200", "$1200.5", "1200,50".
 * Devuelve null si no es un monto válido.
 */
export function parseMoneyInput(text: string): Cents | null {
  let clean = text.replace(/[\s$]/g, "");
  if (clean === "") return null;
  // "1200,50" (coma decimal) → "1200.50"; "1,200" o "1,200.50" (coma de miles) → sin coma.
  if (/^\d+,\d{1,2}$/.test(clean)) clean = clean.replace(",", ".");
  else clean = clean.replace(/,/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return toCents(clean.endsWith(".") ? clean.slice(0, -1) : clean);
}
