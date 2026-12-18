import assert from "node:assert/strict";
import { test } from "node:test";
import type { PosCatalog } from "../api/types.ts";
import { describeLine, type CartLine, type ComboPart } from "./cart.ts";
import { comboHint, countInCart, fillSameParts, menuSections, productHint } from "./menu.ts";

const size = (id: number, name: string, max: number) => ({ id, name, price: "100.00", min_flavors: max ? 1 : 0, max_flavors: max, included_flavors: 1, extra_flavor_price: "0.00", allows_half_and_half: false, extras: [] });
const flavor = (id: number, name: string) => ({ id, name, description: null });
const catalog = {
  categories: [
    { id: 1, name: "Pizzas", products: [{ id: 10, name: "Pizza", description: null, image_url: null, sizes: [size(1, "Mediana", 2), size(2, "Grande", 2)], flavors: [flavor(1, "Hawaiana"), flavor(2, "Piñeso")] }] },
    { id: 2, name: "Conos", products: [{ id: 20, name: "Cono pizza", description: null, image_url: null, sizes: [size(3, "Individual", 1)], flavors: [flavor(3, "Hawaiano"), flavor(4, "Jamón")] }] },
    { id: 3, name: "Vacía", products: [] },
  ],
  combos: [{ id: 5, name: "Promo", description: null, price: "175.00", image_url: null, available_days: [], available_today: true, items: [
    { id: 1, size_id: 1, quantity: 1, allows_extras: true, name: "Pizza Mediana", flavor_ids: null }, { id: 2, size_id: 3, quantity: 2, allows_extras: true, name: "Cono pizza Individual", flavor_ids: null }] }],
  zones: [], settings: {}, version: 1, business_date: "2026-12-18",
} as unknown as PosCatalog;

test("Todo muestra cada categoría con productos y al final los paquetes", () => {
  assert.deepEqual(menuSections(catalog, "all", "").map((s) => s.title), ["Pizzas", "Conos", "Paquetes"]);
  assert.deepEqual(menuSections(catalog, 2, "").map((s) => s.title), ["Conos"]);
  assert.deepEqual(menuSections(catalog, "combos", "").map((s) => s.title), ["Paquetes"]);
});

test("buscar un sabor encuentra el producto y dice qué sabor coincidió, sin importar acentos ni categoría", () => {
  const [pizza, cono] = menuSections(catalog, "combos", "hawaian");
  assert.deepEqual(pizza.hits[0].flavors, [{ id: 1, name: "Hawaiana" }]);
  assert.deepEqual(cono.hits[0].flavors, [{ id: 3, name: "Hawaiano" }]);
  assert.equal(menuSections(catalog, "all", "pineso")[0].hits[0].flavors[0].name, "Piñeso");
  assert.deepEqual(menuSections(catalog, "all", "no existe"), []);
});

test("buscar el nombre del producto no marca ningún sabor, y encuentra los paquetes que lo traen", () => {
  const sections = menuSections(catalog, "all", "cono");
  assert.deepEqual(sections.map((s) => s.title), ["Conos", "Paquetes"]);
  assert.deepEqual(sections[0].hits[0].flavors, []);
});

test("los detalles dicen qué se elige y qué incluye el paquete", () => {
  assert.equal(productHint(catalog.categories[0].products[0]), "2 tamaños · 2 sabores");
  assert.equal(productHint(catalog.categories[1].products[0]), "Individual · 2 sabores");
  assert.equal(comboHint(catalog.combos[0]), "1 Pizza Mediana + 2 Cono pizza Individual");
});

test("cuenta lo que ya va en el pedido sumando renglones del mismo producto", () => {
  const product = { kind: "product", productId: 10 } as CartLine;
  const n = countInCart([{ ...product, quantity: 2 } as CartLine, { ...product, quantity: 1 } as CartLine, { kind: "combo", comboId: 5, quantity: 1 } as CartLine]);
  assert.equal(n.products.get(10), 3);
  assert.equal(n.combos.get(5), 1);
});

test("poner el mismo sabor llena solo las piezas iguales que faltan", () => {
  const part = (comboItemId: number, ...names: string[]): ComboPart => ({ comboItemId, sizeId: 1, name: "x", flavors: names.map((name, id) => ({ id, name })), extras: [], notes: "" });
  const filled = fillSameParts([part(2, "Jamón"), part(2), part(2, "Pepperoni"), part(1)], 0);
  assert.deepEqual(filled.map((p) => p.flavors.map((f) => f.name)), [["Jamón"], ["Jamón"], ["Pepperoni"], []]);
});

test("el detalle del paquete junta las piezas iguales y muestra sus extras y notas", () => {
  const part = (name: string, flavor: string, more: Partial<ComboPart> = {}): ComboPart => ({ comboItemId: 1, sizeId: 1, name, flavors: [{ id: 1, name: flavor }], extras: [], notes: "", ...more });
  const line: CartLine = { key: "a", kind: "combo", comboId: 5, name: "Promo", quantity: 1, parts: [
    part("Cono", "Jamón"), part("Cono", "Jamón"), part("Pizza", "Queso", { extras: [{ id: 1, name: "Orilla", kind: "add", price: "20.00" }], notes: "bien dorada" })] };
  assert.equal(describeLine(line), "2 × Cono: Jamón · Pizza: Queso, + Orilla, bien dorada");
});
