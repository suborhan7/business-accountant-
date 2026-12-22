import test from "node:test";
import assert from "node:assert/strict";
import { applyPatch, calc, emptyBook, guessCols, importPatch, invert, num, parseTable, readRows, readStatus, type Book, type Patch } from "../src/lib/logic.ts";
let k = 0; const uid = () => "id" + ++k;
const sorted = (b: Book) => Object.fromEntries(Object.entries(b).map(([t, r]) => [t, [...r].sort((a, z) => a.id.localeCompare(z.id))]));
const base: Book = {
  cars: [{ id: "c1", name: "Skyline", brand: "", price: 650 }, { id: "c2", name: "Porsche", brand: "", price: 800 }],
  lots: [{ id: "l1", car_id: "c1", qty: 10, cost: 400, stage: "stock", bought_on: "2026-11-02" }, { id: "l2", car_id: "c1", qty: 6, cost: 450, stage: "shipping", bought_on: "2026-12-02" }, { id: "l3", car_id: "c1", qty: 5, cost: 999, stage: "upcoming", bought_on: "2026-12-02" }],
  orders: [{ id: "o1", customer: "Rafi", note: "", ordered_on: "2026-12-10" }],
  items: [{ id: "i1", order_id: "o1", car_id: "c1", name: "Skyline", qty: 2, price: 650, status: "delivered" }, { id: "i2", order_id: "o1", car_id: "c2", name: "Porsche", qty: 1, price: 800, status: "prebooked" }],
  payments: [{ id: "p1", order_id: "o1", amount: 1000, paid_on: "2026-12-10" }], costs: [{ id: "x1", what: "", type: "customs", amount: 900, spent_on: "2026-12-11" }],
};
test("totals", () => {
  const { t, cars, months, owes } = calc(base);
  assert.equal(t.stock, 8); assert.equal(t.bought, 16); assert.equal(t.sold, 2); assert.equal(t.sales, 1300); assert.equal(t.due, 1100); assert.equal(t.duePre, 800);
  assert.equal(t.spent, 10 * 400 + 6 * 450 + 900); assert.equal(t.received, 1000); assert.equal(cars.get("c2")!.free, -1); assert.equal(cars.get("c1")!.free, 19);
  assert.deepEqual(months, [["2026-12", { in: 1000, out: 3600 }], ["2026-11", { in: 0, out: 4000 }]]); assert.deepEqual(owes, [{ name: "Rafi", due: 1100 }]);
});
test("undo restores every kind of change", () => {
  const ps: Patch[] = [{ del: { cars: ["c1"] } }, { del: { orders: ["o1"] } }, { del: { lots: ["l1"] }, lots: [{ ...base.lots[1], qty: 1 }, { ...base.lots[1], id: "n1" }] }, { cars: [{ id: "n", name: "New", brand: "", price: 0 }], items: [{ ...base.items[0], status: "cancelled" }] }];
  for (const p of ps) { const after = applyPatch(base, p); assert.notDeepEqual(sorted(after), sorted(base)); assert.deepEqual(sorted(applyPatch(after, invert(base, p))), sorted(base)); }
});
test("numbers and statuses", () => {
  assert.equal(num("৳১,২০০"), 1200); assert.equal(num("abc"), 0);
  assert.equal(readStatus("Delivery pending", true).status, "sold"); assert.equal(readStatus("Delivered", true).status, "delivered"); assert.equal(readStatus("arriving in shipment", false).stage, "shipping"); assert.equal(readStatus("pre book", true).stage, "upcoming");
});
test("sheet import joins existing cars and undoes cleanly", () => {
  const rows = parseTable("Car name\tPrice\tCustomer\tStatus\nToyota Supra\t500\tTanvir\tDelivered\nToyota Supra\t500\tSadia\tpre book\nskyline\t650\tTanvir\tdelivery baki\nMazda\t550\t\tin stock\nTotal\t2200\t\t");
  const g = guessCols(rows); assert.deepEqual(g, { header: true, cols: ["name", "price", "customer", "status"] });
  const r = readRows(rows.slice(1), g.cols); assert.equal(r.skipped, 1);
  const p = importPatch(base, r.rows, true, "2026-12-23", uid), b = applyPatch(base, p), t = calc(b).t;
  assert.equal(p.cars!.length, 2); assert.equal(p.orders!.length, 2); assert.equal(t.stock, 10); assert.equal(t.sales, 1300 + 1150); assert.equal(t.received, 1500);
  assert.deepEqual(sorted(applyPatch(b, invert(base, p))), sorted(base)); assert.deepEqual(emptyBook().cars, []);
});
