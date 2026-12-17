import { test } from "node:test";
import assert from "node:assert/strict";
import type { Order, OrderItem } from "../api/types.ts";
import { customerTicket, kitchenTicket, ticketDots, type Receipt } from "./ticketHtml.ts";

const item = (o: Partial<OrderItem>): OrderItem => ({
  id: 1, line_type: "product", name: "", quantity: 1, unit_price: "0", half_and_half_price: "0", extra_flavors_price: "0", extras_price: "0",
  line_total: "0", notes: null, flavors: [], extras: [], parts: [], ...o,
});

const order = {
  id: 1, daily_number: 29, type: "delivery", payment_status: "partial", scheduled_for: null, contact_name: "Jimena <b>R</b>", contact_phone: "2223615669",
  subtotal: "190.00", discount: "0", points_discount: "0", delivery_fee: "20.00", total: "210.00", paid_total: "100.00", pending_amount: "110.00",
  notes: null, confirmed_at: "2026-12-15T23:58:00Z", user: { id: 1, name: "Rosa" },
  payments: [{ id: 1, method: "cash", amount: "100.00", received_amount: "100.00", change_amount: "0", reference: null, voided_at: null, created_at: "" }],
  delivery: { address: "Ajusco 2", references: "Portón blanco", map_url: null, zone_name: null, collect_on_delivery: true, cash_to_bring: null, driver_id: null, dispatched_at: null, delivered_at: null },
  items: [
    item({ name: "Pizza Grande", line_total: "170.00", half_and_half_price: "20.00", flavors: [{ name: "Hawaiana", fraction: ".5" }, { name: "Mexicana", fraction: ".5" }], extras: [{ name: "Sin cebolla", kind: "remove", price: "0" }] }),
    item({ name: "Refresco", line_total: "20.00" }),
  ],
} as unknown as Order;
const receipt: Receipt = { business: { display_name: "Mi Pizzería", phone: "248 115 1278", whatsapp: null, address: null, receipt_footer: null }, order, timezone: "America/Mexico_City" };

test("el ticket del cliente lleva número, cliente, productos, total y lo que falta cobrar", () => {
  const html = customerTicket(receipt, { paper: 58 });
  assert.match(html, /#29/);
  assert.match(html, /Ajusco 2/);
  assert.match(html, /Mitad y mitad: Hawaiana \/ Mexicana/);
  assert.match(html, /Sin cebolla/);
  assert.match(html, /Total: \$210\.00/);
  assert.match(html, /POR COBRAR \$110\.00/);
  assert.match(html, /2 productos \(Ctd\.: 2\)/);
  assert.match(html, /¡Gracias por su compra!/);
  assert.match(html, new RegExp(`--w:${ticketDots(58)}px`));
});

test("los textos escritos por personas no se interpretan como HTML", () => {
  const html = customerTicket(receipt);
  assert.doesNotMatch(html, /Jimena <b>/);
  assert.match(html, /Jimena &lt;b&gt;R&lt;\/b&gt;/);
});

test("con logo se muestra la imagen; sin logo, el nombre del negocio", () => {
  assert.match(customerTicket(receipt, { logo: "data:image/png;base64,AAAA" }), /<img class="logo" src="data:image\/png;base64,AAAA">/);
  assert.doesNotMatch(customerTicket(receipt), /<img/);
});

test("la comanda de cocina no lleva precios y resalta lo que se quita", () => {
  const html = kitchenTicket(receipt);
  assert.doesNotMatch(html, /\$170\.00/);
  assert.match(html, /<b>SIN<\/b> cebolla/);
  assert.match(html, /A DOMICILIO/);
});
