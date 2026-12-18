import { test } from "node:test";
import assert from "node:assert/strict";
import type { PosCatalog } from "../api/types.ts";
import { cartProblems, emptyParts, groupPieces, indexCatalog, isCustomizable, lineTotal, toOrderItems, totals, type CartLine } from "./cart.ts";

const catalog: PosCatalog = {
  categories: [{ id: 1, name: "Pizzas", products: [{ id: 1, name: "Pizza", description: null, image_url: null,
    sizes: [{ id: 10, name: "Grande", price: "189.00", min_flavors: 1, max_flavors: 2, included_flavors: 1, extra_flavor_price: "0.00", allows_half_and_half: true, extras: [{ id: 5, name: "Orilla rellena", kind: "add", price: "45.00" }] },
      { id: 11, name: "Alitas 10", price: "150.00", min_flavors: 1, max_flavors: 3, included_flavors: 1, extra_flavor_price: "10.00", allows_half_and_half: false, extras: [] },
      { id: 13, name: "Alitas 24", price: "380.00", min_flavors: 1, max_flavors: 6, included_flavors: 3, extra_flavor_price: "15.00", allows_half_and_half: false, extras: [] },
      { id: 12, name: "Familiar", price: "250.00", min_flavors: 1, max_flavors: 3, included_flavors: 1, extra_flavor_price: "0.00", allows_half_and_half: true, extras: [] }],
    flavors: [{ id: 1, name: "Hawaiana", description: null }, { id: 2, name: "Jamón", description: null }, { id: 3, name: "BBQ", description: null }] }] }],
  combos: [{ id: 7, name: "Dos grandes", description: null, price: "320.00", image_url: null, available_days: ["mon"], available_today: true, items: [{ id: 70, size_id: 10, quantity: 2, allows_extras: true, name: "Pizza grande", flavor_ids: null }] },
    { id: 9, name: "Pizza + 24 alitas", description: null, price: "520.00", image_url: null, available_days: ["mon"], available_today: true, items: [
      { id: 90, size_id: 10, quantity: 1, allows_extras: false, name: "Pizza grande", flavor_ids: null }, { id: 91, size_id: 13, quantity: 1, allows_extras: false, name: "Alitas 24", flavor_ids: null }] },
    { id: 8, name: "Tricombo", description: null, price: "260.00", image_url: null, available_days: ["mon"], available_today: true, items: [{ id: 80, size_id: 11, quantity: 1, allows_extras: false, name: "Alitas 10", flavor_ids: null }] }],
  zones: [], settings: { half_and_half_price: "20.00", loyalty_enabled: false, loyalty_point_value: "1.00", allow_sale_without_stock: false }, version: 1, business_date: "2026-12-15",
};
const index = indexCatalog(catalog);
const pizza = (flavors: number[], extras = false, quantity = 1): CartLine => ({ key: "a", kind: "product", productId: 1, productName: "Pizza", sizeId: 10, sizeName: "Grande", quantity,
  flavors: flavors.map((id) => ({ id, name: `F${id}` })), extras: extras ? [{ id: 5, name: "Orilla rellena", kind: "add", price: "45.00" }] : [], notes: "" });

test("mitad y mitad suma el precio fijo, igual para cualquier tamaño", () => {
  assert.equal(lineTotal(pizza([1]), index), 18900);
  assert.equal(lineTotal(pizza([1, 2]), index), 20900);
  assert.equal(lineTotal(pizza([1, 2], true, 2), index), (18900 + 2000 + 4500) * 2);
});

test("varios sabores sin mitad y mitad cobran extra por cada sabor después del primero", () => {
  const wings: CartLine = { ...pizza([1, 2, 3]), sizeId: 11 } as CartLine;
  assert.equal(lineTotal(wings, index), 15000 + 2000);
});

test("paquete: precio fijo más extras de sus piezas", () => {
  const parts = emptyParts(catalog.combos[0]);
  assert.equal(parts.length, 2);
  parts[0].flavors = [{ id: 1, name: "Hawaiana" }];
  parts[1].flavors = [{ id: 2, name: "Jamón" }];
  parts[1].extras = [{ id: 5, name: "Orilla", kind: "add", price: "45.00" }];
  const line: CartLine = { key: "c", kind: "combo", comboId: 7, name: "Dos grandes", quantity: 1, parts };
  assert.equal(lineTotal(line, index), 36500);
  assert.deepEqual(cartProblems([line], index), []);
  assert.deepEqual(toOrderItems([line])[0], { type: "combo", combo_id: 7, parts: [{ combo_item_id: 70, flavors: [1], extras: [], notes: null }, { combo_item_id: 70, flavors: [2], extras: [5], notes: null }] });
});

test("mitad y mitad con 3 sabores también cobra el precio fijo (como la v1)", () => {
  const familiar: CartLine = { ...pizza([1, 2, 3]), sizeId: 12 } as CartLine;
  assert.equal(lineTotal(familiar, index), 25000 + 2000);
});

test("paquete: las piezas pueden combinar sabores y cobran mitad y mitad o sabor extra", () => {
  const parts = emptyParts(catalog.combos[0]);
  parts[0].flavors = [{ id: 1, name: "Hawaiana" }, { id: 2, name: "Jamón" }];
  parts[1].flavors = [{ id: 3, name: "BBQ" }];
  const dos: CartLine = { key: "d", kind: "combo", comboId: 7, name: "Dos grandes", quantity: 1, parts };
  assert.equal(lineTotal(dos, index), 32000 + 2000);
  assert.deepEqual(cartProblems([dos], index), []);

  const tri = emptyParts(catalog.combos.find((x) => x.id === 8)!);
  tri[0].flavors = [{ id: 1, name: "BBQ" }, { id: 2, name: "Búfalo" }];
  const tricombo: CartLine = { key: "t", kind: "combo", comboId: 8, name: "Tricombo", quantity: 1, parts: tri };
  assert.equal(lineTotal(tricombo, index), 26000 + 1000);
  assert.deepEqual(cartProblems([tricombo], index), []);
  tri[0].flavors = [];
  assert.match(cartProblems([tricombo], index)[0], /Elige de 1 a 3 sabores/);
});

test("alitas: el precio incluye sus sabores (24 alitas = 3) y se cobra cada sabor de más", () => {
  const wings = (n: number): CartLine => ({ ...pizza([1, 2, 3, 4, 5].slice(0, n)), sizeId: 13 } as CartLine);
  assert.equal(lineTotal(wings(3), index), 38000);
  assert.equal(lineTotal(wings(5), index), 38000 + 2 * 1500);
});

test("paquete pizza + 24 alitas: 1 sabor de pizza (2 con mitad y mitad) y 3 de alitas incluidos", () => {
  const combo = catalog.combos.find((x) => x.id === 9)!;
  const line = (pizzaFlavors: number, wingFlavors: number): CartLine => {
    const parts = emptyParts(combo);
    parts[0].flavors = [1, 2].slice(0, pizzaFlavors).map((id) => ({ id, name: `P${id}` }));
    parts[1].flavors = [1, 2, 3, 4].slice(0, wingFlavors).map((id) => ({ id, name: `A${id}` }));
    return { key: "x", kind: "combo", comboId: 9, name: combo.name, quantity: 1, parts };
  };
  assert.equal(lineTotal(line(1, 3), index), 52000);
  assert.equal(lineTotal(line(2, 3), index), 52000 + 2000);
  assert.equal(lineTotal(line(2, 4), index), 52000 + 2000 + 1500);
});

test("detecta sabores faltantes y productos que ya no existen", () => {
  assert.deepEqual(cartProblems([pizza([])], index), ["Elige de 1 a 2 sabores para Pizza grande."]);
  assert.match(cartProblems([{ ...pizza([1]), sizeId: 99 } as CartLine], index)[0], /ya no está a la venta/);
});

test("totales: descuento, puntos y envío sin bajar de cero", () => {
  assert.deepEqual(totals([pizza([1])], index, { discount: 2000, points: 500, deliveryFee: 3000 }), { subtotal: 18900, discount: 2000, points: 500, deliveryFee: 3000, total: 19400 });
  assert.equal(totals([pizza([1])], index, { discount: 50000, deliveryFee: 3000 }).total, 3000);
});

test("piezas distintas: se juntan las iguales y cada una cobra lo suyo", () => {
  const f = (...ids: number[]) => ids.map((id) => ({ id, name: `F${id}` }));
  const groups = groupPieces([{ flavors: f(1, 2), extras: [], notes: "" }, { flavors: f(3), extras: [], notes: "" }, { flavors: f(2, 1), extras: [], notes: " " }, { flavors: f(3), extras: [], notes: "sin cebolla" }]);
  assert.deepEqual(groups.map((g) => [g.flavors.map((x) => x.id), g.quantity, g.notes.trim()]), [[[1, 2], 2, ""], [[3], 1, ""], [[3], 1, "sin cebolla"]]);
  const lines = groups.map((g, i) => ({ ...pizza([]), ...g, key: String(i) }) as CartLine);
  assert.equal(totals(lines, index).subtotal, 20900 * 2 + 18900 * 2);
  assert.deepEqual(toOrderItems(lines).map((x) => [x.flavors, x.quantity]), [[[1, 2], 2], [[3], 1], [[3], 1]]);
});

test("solo se pregunta si va diferente cuando hay algo que elegir", () => {
  const { product, size } = index.sizes.get(10)!;
  assert.equal(isCustomizable(product, size), true);
  assert.equal(isCustomizable({ ...product, flavors: [] }, { ...size, max_flavors: 0, extras: [] }), false);
});
