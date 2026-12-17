/** La API manda fechas en UTC (ISO). Se muestran en la zona horaria de la sucursal. */
let zone = "America/Mexico_City";
export function setTimezone(timezone: string): void { zone = timezone || zone; }
export function timezone(): string { return zone; }

const parse = (iso: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso.replace(" ", "T")}Z`);

export function time(iso: string | null | undefined): string {
  if (!iso) return "";
  return parse(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", timeZone: zone });
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  return parse(iso).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: zone });
}

/** "2026-12-15" (fecha de negocio) → "mar 15 dic". */
export function businessDate(date: string | null | undefined): string {
  if (!date) return "";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** Minutos desde una fecha ISO (para "hace 12 min"). */
export function minutesSince(iso: string | null | undefined, now = Date.now()): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((now - parse(iso).getTime()) / 60000));
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  const m = minutesSince(iso, now);
  if (m < 1) return "ahora";
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  return `hace ${h} h ${m % 60 ? `${m % 60} min` : ""}`.trim();
}

/** Fecha local de la sucursal en formato YYYY-MM-DD. */
export function todayLocal(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: zone });
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days, 12));
  return next.toISOString().slice(0, 10);
}

/** Hora local de la sucursal "HH:MM" dentro de N minutos (para pedidos programados). */
export function localTimeIn(minutes: number, now = new Date()): string {
  return new Date(now.getTime() + minutes * 60000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: zone });
}
