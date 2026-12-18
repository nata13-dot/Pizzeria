/**
 * Carrito del punto de venta. Lógica pura (sin React) para poder probarla.
 * El servidor recalcula todo; aquí solo se anticipa el total en pantalla.
 */
import type { PosCatalog, PosCombo, PosComboItem, PosExtra, PosProduct, PosSize } from "../api/types.ts";
import { toCents, type Cents } from "../lib/money.ts";

export type Pick = { id: number; name: string };
export type ExtraPick = Pick & { kind: PosExtra["kind"]; price: string };

export type ProductLine = {
  key: string; kind: "product"; productId: number; productName: string; sizeId: number; sizeName: string;
  quantity: number; flavors: Pick[]; extras: ExtraPick[]; notes: string;
};
export type ComboPart = { comboItemId: number; sizeId: number; name: string; flavors: Pick[]; extras: ExtraPick[]; notes: string };
export type ComboLine = { key: string; kind: "combo"; comboId: number; name: string; quantity: 1; parts: ComboPart[] };
export type CartLine = ProductLine | ComboLine;

export type Index = { sizes: Map<number, { size: PosSize; product: PosProduct }>; combos: Map<number, PosCombo>; halfPrice: Cents };

export function indexCatalog(catalog: PosCatalog): Index {
  const sizes = new Map<number, { size: PosSize; product: PosProduct }>();
  for (const category of catalog.categories) for (const product of category.products) for (const size of product.sizes) sizes.set(size.id, { size, product });
  return { sizes, combos: new Map(catalog.combos.map((c) => [c.id, c])), halfPrice: toCents(catalog.settings.half_and_half_price) };
}

/** Mitad y mitad: tamaño que lo permite con 2 sabores o más → precio fijo del negocio (igual que la v1). */
export const isHalfAndHalf = (size: PosSize, flavorCount: number) => size.allows_half_and_half && flavorCount >= 2;

/**
 * Lo que se suma por elegir más de un sabor (debe coincidir con OrderPricer del servidor):
 * mitad y mitad → precio fijo; si no (ej. alitas) el precio ya incluye `included_flavors` sabores
 * (24 alitas = 3) y se cobra cada sabor de más.
 * Aplica igual dentro de los paquetes (ej. las alitas del tricombo).
 */
export const includedFlavors = (size: PosSize) => Math.max(1, size.included_flavors ?? 1);

export function flavorSurcharge(size: PosSize, flavorCount: number, halfPrice: Cents): Cents {
  if (isHalfAndHalf(size, flavorCount)) return halfPrice;
  const extra = flavorCount - includedFlavors(size);
  return extra > 0 ? toCents(size.extra_flavor_price) * extra : 0;
  return 0;
}

/** Precio unitario de un producto armado (sin multiplicar por cantidad). */
export function productUnitPrice(size: PosSize, flavorCount: number, extras: ExtraPick[], halfPrice: Cents): Cents {
  let unit = toCents(size.price) + flavorSurcharge(size, flavorCount, halfPrice);
  for (const extra of extras) unit += toCents(extra.price);
  return unit;
}

export function lineTotal(line: CartLine, index: Index): Cents {
  if (line.kind === "product") {
    const entry = index.sizes.get(line.sizeId);
    if (!entry) return 0;
    return productUnitPrice(entry.size, line.flavors.length, line.extras, index.halfPrice) * line.quantity;
  }
  const combo = index.combos.get(line.comboId);
  if (!combo) return 0;
  return toCents(combo.price) + line.parts.reduce((sum, part) => {
    const entry = index.sizes.get(part.sizeId);
    const surcharge = entry ? flavorSurcharge(entry.size, part.flavors.length, index.halfPrice) : 0;
    return sum + surcharge + part.extras.reduce((s, e) => s + toCents(e.price), 0);
  }, 0);
}

/** Qué le falta a la línea para poder venderse; null si está completa. */
export function flavorProblem(size: PosSize, count: number, label: string): string | null {
  if (count >= size.min_flavors && count <= size.max_flavors) return null;
  if (size.max_flavors === 0) return `${label} no lleva sabor.`;
  if (size.min_flavors === size.max_flavors) return `Elige ${size.min_flavors} ${size.min_flavors === 1 ? "sabor" : "sabores"} para ${label}.`;
  return `Elige de ${size.min_flavors} a ${size.max_flavors} sabores para ${label}.`;
}

/** Cada pieza de un paquete sigue las reglas de sabores de su tamaño (puede combinar sabores). */
export function comboPartProblem(part: ComboPart, size: PosSize): string | null {
  return flavorProblem(size, part.flavors.length, part.name);
}

/** Problemas que impiden vender el carrito, o lista vacía. Detecta catálogo cambiado. */
export function cartProblems(lines: CartLine[], index: Index): string[] {
  const problems: string[] = [];
  for (const line of lines) {
    if (line.kind === "product") {
      const entry = index.sizes.get(line.sizeId);
      if (!entry) { problems.push(`${line.productName} ${line.sizeName} ya no está a la venta. Quítalo del pedido.`); continue; }
      const flavorIds = new Set(entry.product.flavors.map((f) => f.id));
      const extraIds = new Set(entry.size.extras.map((e) => e.id));
      if (line.flavors.some((f) => !flavorIds.has(f.id)) || line.extras.some((e) => !extraIds.has(e.id))) {
        problems.push(`${line.productName} ${line.sizeName} cambió en el menú. Quítalo y agrégalo de nuevo.`);
        continue;
      }
      const problem = flavorProblem(entry.size, line.flavors.length, `${line.productName} ${line.sizeName.toLowerCase()}`);
      if (problem) problems.push(problem);
    } else {
      const combo = index.combos.get(line.comboId);
      if (!combo) { problems.push(`${line.name} ya no está disponible. Quítalo del pedido.`); continue; }
      if (!combo.available_today) problems.push(`${line.name} no está disponible hoy.`);
      const expected = combo.items.reduce((n, item) => n + item.quantity, 0);
      if (expected !== line.parts.length || line.parts.some((p) => !combo.items.some((i) => i.id === p.comboItemId))) {
        problems.push(`${line.name} cambió en el menú. Quítalo y agrégalo de nuevo.`);
        continue;
      }
      for (const part of line.parts) {
        const entry = index.sizes.get(part.sizeId);
        const problem = entry ? comboPartProblem(part, entry.size) : `${part.name} ya no está a la venta.`;
        if (problem) problems.push(`${line.name}: ${problem}`);
      }
    }
  }
  return problems;
}

/** Lo que se puede elegir distinto en cada unidad de un mismo producto. */
export type Piece = { flavors: Pick[]; extras: ExtraPick[]; notes: string };

/** ¿Tiene algo que elegir, además de la cantidad? Si no (ej. un refresco), otra unidad siempre es igual. */
export const isCustomizable = (product: PosProduct, size: PosSize) => (size.max_flavors > 0 && product.flavors.length > 1) || size.extras.length > 0;

/** Junta las piezas iguales (aunque se eligieran en otro orden) para que el pedido y la comanda no repitan renglones. */
export function groupPieces(pieces: Piece[]): (Piece & { quantity: number })[] {
  const ids = (list: Pick[]) => list.map((x) => x.id).sort((a, b) => a - b).join(",");
  const groups = new Map<string, Piece & { quantity: number }>();
  for (const piece of pieces) {
    const key = JSON.stringify([ids(piece.flavors), ids(piece.extras), piece.notes.trim()]);
    const same = groups.get(key);
    if (same) same.quantity += 1; else groups.set(key, { ...piece, quantity: 1 });
  }
  return [...groups.values()];
}

/** Piezas vacías de un paquete, una por cada unidad de cada combo_item. */
export function emptyParts(combo: PosCombo): ComboPart[] {
  return combo.items.flatMap((item: PosComboItem) => Array.from({ length: item.quantity }, () => ({ comboItemId: item.id, sizeId: item.size_id, name: item.name, flavors: [], extras: [], notes: "" })));
}

/** Convierte las líneas al formato de POST /orders. */
export function toOrderItems(lines: CartLine[]) {
  return lines.map((line) => line.kind === "product"
    ? { size_id: line.sizeId, quantity: line.quantity, flavors: line.flavors.map((f) => f.id), extras: line.extras.map((e) => e.id), notes: line.notes.trim() || null }
    : { type: "combo" as const, combo_id: line.comboId, parts: line.parts.map((p) => ({ combo_item_id: p.comboItemId, flavors: p.flavors.map((f) => f.id), extras: p.extras.map((e) => e.id), notes: p.notes.trim() || null })) });
}

export function describeLine(line: CartLine): string {
  if (line.kind === "combo") {
    // Las piezas iguales se juntan: "4 × Cono: Jamón" en vez de repetirlo cuatro veces.
    const pieces = new Map<string, number>();
    for (const p of line.parts) {
      const detail = [p.flavors.map((f) => f.name).join(" / "), ...p.extras.map((e) => (e.kind === "add" ? `+ ${e.name}` : e.name)), p.notes.trim()].filter(Boolean).join(", ");
      const text = detail ? `${p.name}: ${detail}` : p.name;
      pieces.set(text, (pieces.get(text) ?? 0) + 1);
    }
    return [...pieces].map(([text, n]) => (n > 1 ? `${n} × ${text}` : text)).join(" · ");
  }
  const flavors = line.flavors.length === 2 ? `Mitad ${line.flavors[0].name} / mitad ${line.flavors[1].name}` : line.flavors.map((f) => f.name).join(", ");
  const extras = line.extras.map((e) => (e.kind === "add" ? `+ ${e.name}` : e.name)).join(", ");
  return [flavors, extras, line.notes.trim()].filter(Boolean).join(" · ");
}

export type Totals = { subtotal: Cents; discount: Cents; points: Cents; deliveryFee: Cents; total: Cents };

export function totals(lines: CartLine[], index: Index, opts: { discount?: Cents; points?: Cents; deliveryFee?: Cents; courtesy?: boolean } = {}): Totals {
  const subtotal = lines.reduce((sum, line) => sum + lineTotal(line, index), 0);
  const discount = Math.min(opts.discount ?? 0, subtotal);
  const points = Math.min(opts.points ?? 0, Math.max(subtotal - discount, 0));
  const deliveryFee = opts.deliveryFee ?? 0;
  return { subtotal, discount, points, deliveryFee, total: Math.max(subtotal - discount - points, 0) + deliveryFee };
}

let counter = 0;
export const lineKey = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`;
