/** Lo que la pantalla de venta muestra del menú. Lógica pura (sin React) para poder probarla. */
import type { PosCatalog, PosCombo, PosProduct } from "../api/types.ts";
import type { CartLine, ComboPart, Pick } from "./cart.ts";

export const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "5 tamaños · 11 sabores": qué se va a elegir al tocar el producto. */
export function productHint(p: PosProduct): string {
  const parts: string[] = [];
  parts.push(p.sizes.length > 1 ? plural(p.sizes.length, "tamaño", "tamaños") : p.sizes[0]?.name ?? "");
  if (p.flavors.length > 1 && p.sizes.some((s) => s.max_flavors > 0)) parts.push(plural(p.flavors.length, "sabor", "sabores"));
  return parts.filter(Boolean).join(" · ");
}

/** "1 Pizza Mediana 35 cm + 2 Cono pizza Individual": qué trae el paquete, sin tener que abrirlo. */
export const comboHint = (combo: PosCombo) => combo.items.map((i) => `${i.quantity} ${i.name}`).join(" + ");

export type MenuHit = { product: PosProduct; /** Sabores que coinciden cuando lo buscado no es el nombre del producto. */ flavors: Pick[] };
export type MenuSection = { key: string; title: string; hits: MenuHit[]; combos: PosCombo[] };
export type MenuFilter = number | "combos" | "all";

/** Secciones a mostrar. Al buscar se revisa todo el menú, sin importar la categoría elegida. */
export function menuSections(catalog: PosCatalog, filter: MenuFilter, search: string): MenuSection[] {
  const q = normalize(search);
  const hits = (products: PosProduct[]): MenuHit[] => products.flatMap((product) => {
    if (!q || normalize(product.name).includes(q)) return [{ product, flavors: [] }];
    const flavors = product.flavors.filter((f) => normalize(f.name).includes(q)).map((f) => ({ id: f.id, name: f.name }));
    return flavors.length ? [{ product, flavors }] : [];
  });
  const sections: MenuSection[] = catalog.categories
    .filter((cat) => q || filter === "all" || filter === cat.id)
    .map((cat) => ({ key: String(cat.id), title: cat.name, hits: hits(cat.products), combos: [] }));
  if (q || filter === "all" || filter === "combos") {
    sections.push({ key: "combos", title: "Paquetes", hits: [], combos: catalog.combos.filter((cb) => !q || normalize(`${cb.name} ${comboHint(cb)}`).includes(q)) });
  }
  return sections.filter((s) => s.hits.length + s.combos.length > 0);
}

/** Cuántas piezas de cada producto o paquete ya van en el pedido. */
export function countInCart(lines: CartLine[]): { products: Map<number, number>; combos: Map<number, number> } {
  const products = new Map<number, number>();
  const combos = new Map<number, number>();
  for (const line of lines) {
    const [map, id] = line.kind === "product" ? [products, line.productId] as const : [combos, line.comboId] as const;
    map.set(id, (map.get(id) ?? 0) + line.quantity);
  }
  return { products, combos };
}

/** Pasa los sabores de una pieza a todas las del mismo tipo que siguen sin elegir. No toca las ya elegidas. */
export function fillSameParts(parts: ComboPart[], from: number): ComboPart[] {
  const source = parts[from];
  return parts.map((p, i) => (i !== from && p.comboItemId === source.comboItemId && p.flavors.length === 0 ? { ...p, flavors: [...source.flavors] } : p));
}
