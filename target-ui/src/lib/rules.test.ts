// Self-check (uses data/seed.json as a fixture; the app itself starts from data/base.json): the seed must reproduce the numbers fixed in docs/02-business-rules.md
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { packagingStock, partyBalance, openInvoices, dayData, checkSale, stockTotal, costParts } from "./rules.ts";
import type { DB } from "./types.ts";

const db = { adjustments: {}, ...JSON.parse(readFileSync(new URL("../data/seed.json", import.meta.url), "utf8")) } as DB;

test("derived numbers match the prototype", () => {
  assert.equal(packagingStock(db, "k01"), 4880);
  assert.equal(partyBalance(db, "v-factory"), 19575);
  assert.equal(partyBalance(db, "v-marawan"), 45753.6);
  assert.equal(dayData(db, "2026-12-09").netCash, 775);
});
test("FIFO flags the old credit invoice as overdue", () => {
  assert.ok(openInvoices(db, "c-demo1")[0].overdue);
});
test("credit is blocked for a cash-only customer", () => {
  const inv = { type: "sale", no: "S-9", date: "2026-12-09", partyId: "c-demo2", payType: "credit", lines: [] } as const;
  assert.equal(checkSale(db, { ...inv, lines: [] }, db.parties["c-demo2"]).block.length, 1);
});

test("an unconfirmed factory receipt is not in stock until confirmed", () => {
  const before = stockTotal(db, "p01");
  const un = { ...db, invoices: { ...db.invoices, "f-0001": { ...db.invoices["f-0001"], receivedConfirmed: false } } } as DB;
  assert.ok(stockTotal(un, "p01") < before);
  assert.equal(partyBalance(un, "v-factory"), 19575); // money owed does not wait for the count
});
test("cost is unknown without a box or carton price", () => {
  assert.equal(costParts(db, db.products["p09"]).known, false);
  assert.equal(costParts(db, db.products["p01"]).known, true);
});

import { parseOrder } from "./orders.ts";
test("store message parses, Arabic digits included", () => {
  const o = parseOrder("طلب جديد من متجر تارجت\nكود الطلب: T-AB12\nالاسم: أحمد\nالموبايل: ٠١٠٠٠٠٠٠٠٠٤\n—————\n[p04] لمبة 9 وات أبيض × ٣ كرتونة\n[p10] بلفونيرة × 2 كرتونة\nملاحظات: ");
  assert.deepEqual(o?.lines, [{ ref: "p04", cartons: 3 }, { ref: "p10", cartons: 2 }]);
  assert.equal(o?.phone, "01000000004");
  assert.equal(parseOrder("hello"), null);
});
