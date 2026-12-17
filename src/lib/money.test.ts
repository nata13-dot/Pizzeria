import { test } from "node:test";
import assert from "node:assert/strict";
import { centsToDecimal, money, parseMoneyInput, toCents } from "./money.ts";
import { parseQtyInput, qty } from "./units.ts";

test("convierte texto decimal a centavos sin errores de flotante", () => {
  assert.equal(toCents("189.00"), 18900);
  assert.equal(toCents("0.10"), 10);
  assert.equal(toCents("12.5"), 1250);
  assert.equal(toCents("-3.25"), -325);
  assert.equal(centsToDecimal(25450), "254.50");
  assert.equal(centsToDecimal(5), "0.05");
});

test("lee montos como los escribe la gente", () => {
  assert.equal(parseMoneyInput("1,200"), 120000);
  assert.equal(parseMoneyInput("$1200.5"), 120050);
  assert.equal(parseMoneyInput("1200,50"), 120050);
  assert.equal(parseMoneyInput("abc"), null);
  assert.equal(parseMoneyInput(""), null);
  assert.match(money(120050), /1,200\.50/);
});

test("cantidades: kg y L desde 1000", () => {
  assert.equal(qty("250.000", "g"), "250 g");
  assert.equal(qty("1500", "g"), "1.5 kg");
  assert.equal(qty("2000", "ml"), "2 L");
  assert.equal(qty("1", "pza"), "1 pza");
  assert.equal(parseQtyInput("1,5"), 1.5);
  assert.equal(parseQtyInput("-2"), null);
});
