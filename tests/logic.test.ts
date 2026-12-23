import test from "node:test";
import assert from "node:assert/strict";
import { report, split, type Item, type Kind, type Line, type Move, applyPatch, calc, emptyBook, guessCols, importPatch, invert, num, parseTable, readRows, readStatus, type Book, type Patch } from "../src/lib/logic.ts";
let k = 0; const uid = () => "id" + ++k;
const sorted = (b: Book) => Object.fromEntries(Object.entries(b).map(([t, r]) => [t, [...r].sort((a, z) => a.id.localeCompare(z.id))]));
const base: Book = { people: [], moves: [],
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

// Six made-up months with 70 kinds of event, worked out separately in the "Business accounts simulation" page. The figures below come from it.
const YEAR = "2026-", none = { amount: 0, extra: 0, qty: 0, person_id: null, car_id: null, order_id: null, party: "", reason: "", note: "" };
function simulation(): Book {
  const b = emptyBook(), costs: Record<string, number> = { A: 240, B: 1000, C: 1700, D: 3500, H: 1000, E: 310, G: 1700, A2: 265, K1: 260, K2: 650, K3: 900 };
  for (const c in costs) b.cars.push({ id: c, name: c, brand: "", price: 0, line: c[0] === "K" ? "clothing" : "diecast" });
  b.people.push({ id: "p1", name: "One", role: "partner", share: 33.6 }, { id: "p2", name: "Two", role: "partner", share: 22.4 }, { id: "inv", name: "Investor", role: "investor", share: 24 });
  const mv = (d: string, kind: Kind, o: Partial<Move>) => b.moves.push({ id: uid(), kind, on_date: YEAR + d, ...none, ...o });
  const buy = (d: string, c: string, qty: number, o = {}) => b.lots.push({ id: uid(), car_id: c, qty, cost: costs[c], stage: "stock", bought_on: YEAR + d, ...o });
  const cost = (d: string, type: string, amount: number, o = {}) => b.costs.push({ id: uid(), what: "", type, amount, spent_on: YEAR + d, ...o });
  const sell = (d: string, its: [string, number, number, Item["status"]?][], cash: number, o = {}, cod = 0) => { const id = uid(); b.orders.push({ id, customer: id, note: "", ordered_on: YEAR + d, ...o }); for (const [c, qty, price, status = "delivered"] of its) b.items.push({ id: uid(), order_id: id, car_id: c, name: c, qty, price, status }); if (cash) b.payments.push({ id: uid(), order_id: id, amount: cash, paid_on: YEAR + d }); if (cod) b.payments.push({ id: uid(), order_id: id, amount: cod, paid_on: YEAR + d, via: "courier" }); return id; };
  const month = (m: string, its: [string, number, number][], pd: number, pc: number, ad: number, ac: number) => {
    for (const [line, parcels, ads] of [["diecast", pd, ad], ["clothing", pc, ac]] as [Line, number, number][]) {
      if (!parcels) continue;
      const mine = its.filter((i) => (i[0][0] === "K") === (line === "clothing")), v = mine.reduce((a, i) => a + i[1] * i[2], 0), cod = Math.round(v * 0.65);
      sell(m + "-28", mine, v - cod, { ship_charge: 80 * parcels, ship_fee: 118 * parcels, cod: true }, cod + 80 * parcels); cost(m + "-29", "ads", ads, { line }); cost(m + "-29", "packaging", 40 * parcels, { line });
    }
    cost(m + "-29", "salary", 21500); cost(m + "-29", "fees", { "01": 854, "02": 1614, "03": 2037, "04": 1973, "05": 3696, "06": 2195 }[m]!);
  };
  const settle = (d: string) => mv(d, "courier_in", { amount: calc({ ...b, orders: b.orders }, YEAR + d).have.courier });
  mv("01-01", "put_in", { person_id: "p1", amount: 600000 }); mv("01-01", "put_in", { person_id: "p2", amount: 350000 }); buy("01-01", "H", 50, { person_id: "p2" }); mv("01-02", "put_in", { person_id: "inv", amount: 600000 });
  cost("01-03", "equipment", 54000, { months: 36 }); buy("01-04", "A", 1440); mv("01-08", "lose", { car_id: "A", qty: 60, amount: 9600, reason: "short" }); buy("01-09", "B", 400); month("01", [["A", 160, 350], ["B", 50, 1500], ["H", 15, 1600]], 70, 0, 15000, 0);
  settle("02-05"); buy("02-06", "C", 240, { supplier: "Mini", due: 150000 }); buy("02-07", "D", 20); sell("02-14", [["D", 18, 5400]], 97200); sell("02-18", [["A", 250, 290]], 72500);
  const friend = sell("02-20", [["B", 6, 1500]], 3000); mv("02-22", "lose", { car_id: "C", qty: 1, extra: 118, reason: "fake" }); month("02", [["A", 240, 350], ["B", 90, 1500], ["C", 45, 2300], ["H", 15, 1600]], 130, 0, 18000, 0);
  settle("03-05"); buy("03-06", "E", 400); mv("03-08", "sup_pay", { party: "New", amount: 80000 }); const pre = sell("03-10", [["C", 16, 2300], ["C", 4, 2300, "cancelled"]], 20000 + 20800);
  cost("03-12", "ads", 15000, { line: "diecast", person_id: "p2" }); mv("03-15", "sup_pay", { party: "mini", amount: 150000 }); mv("03-18", "lose", { car_id: "A", qty: 20, reason: "gift" }); sell("03-20", [["A", 40, 280], ["B", 8, 1400]], 22400);
  month("03", [["A", 260, 350], ["B", 90, 1500], ["C", 60, 2300], ["E", 90, 350]], 165, 0, 20000, 0); const no = sell("03-30", [["A", 1, 350, "returned"]], 0); mv("03-30", "fee", { order_id: no, amount: 29 * 190, reason: "refused" });
  mv("04-01", "put_in", { person_id: "inv", amount: 400000 }); cost("04-03", "setup", 25000, { line: "clothing" }); settle("04-05"); buy("04-06", "K1", 500); buy("04-06", "K2", 200); mv("04-09", "lose", { car_id: "K1", qty: 10, reason: "damage" });
  mv("04-13", "refund", { order_id: pre, amount: 3000 }); mv("04-13", "kept", { order_id: pre, amount: 1000 }); buy("04-14", "G", 120); mv("04-16", "sup_back", { party: "New", amount: 20000 }); mv("04-16", "sup_lost", { party: "New", amount: 60000 });
  mv("04-18", "take", { person_id: "p1", amount: 40000 }); mv("04-20", "lose", { car_id: "C", qty: 1, amount: 1000, reason: "courier" }); mv("04-22", "down", { car_id: "B", qty: 12, amount: 300, reason: "damage" });
  month("04", [["A", 200, 350], ["B", 60, 1500], ["C", 45, 2300], ["E", 40, 350], ["G", 40, 1600], ["K1", 120, 550], ["K2", 25, 1100]], 135, 75, 15000, 20000);
  settle("05-05"); mv("05-06", "loan_in", { party: "Uncle", amount: 200000 }); buy("05-07", "K3", 250); buy("05-08", "A2", 720);
  const back = sell("05-12", [["C", 2, 2300, "returned"], ["B", 1, 1500, "returned"], ["C", 1, 2300]], 4600 + 2300); mv("05-12", "refund", { order_id: back, amount: 4600 }); mv("05-12", "fee", { order_id: back, amount: 600 + 1416, reason: "return" });
  // The returned pieces were part of earlier monthly orders in the simulation, so those sales are taken back here.
  const first = b.orders.find((o) => o.ordered_on === YEAR + "02-28")!; for (const [c, q] of [["C", 2], ["B", 1]] as const) b.items.find((i) => i.order_id === first.id && i.car_id === c)!.qty -= q; b.payments.push({ id: uid(), order_id: first.id, amount: -6100, paid_on: YEAR + "02-28" }); b.payments.push({ id: uid(), order_id: back, amount: 6100, paid_on: YEAR + "02-28" }); b.payments.find((p) => p.order_id === back && p.amount === 6900)!.amount = 800;
  mv("05-16", "allow", { order_id: back, amount: 300 }); mv("05-16", "refund", { order_id: back, amount: 300 }); const swap = sell("05-24", [["K1", 1, 550, "returned"]], 0); mv("05-24", "fee", { order_id: swap, amount: 7600, reason: "exchange" });
  month("05", [["A", 150, 350], ["A2", 200, 350], ["B", 40, 1500], ["C", 35, 2300], ["G", 30, 1600], ["H", 12, 1600], ["K1", 170, 550], ["K3", 205, 1500], ["K2", 8, 1100]], 125, 200, 12000, 30000);
  sell("06-03", [["K3", 30, 1000]], 30000); settle("06-05"); mv("06-06", "loan_out", { party: "uncle ", amount: 200000, extra: 8000 }); mv("06-07", "repay", { person_id: "p2", amount: 15000 }); sell("06-10", [["E", 150, 250]], 37500);
  mv("06-15", "take", { person_id: "p2", amount: 15000 }); mv("06-18", "take_goods", { person_id: "p1", car_id: "B", qty: 1 }); mv("06-25", "bad", { order_id: friend, amount: 6000 });
  month("06", [["A2", 290, 350], ["B", 30, 1500], ["C", 22, 2300], ["G", 10, 1600], ["K1", 125, 550], ["K2", 2, 1100]], 110, 75, 12000, 12000); mv("06-30", "fee", { order_id: no, amount: 31 * 190, reason: "refused" }); mv("06-30", "fee", { order_id: swap, amount: 39 * 190, reason: "refused" });
  mv("06-30", "lose", { car_id: "A", qty: 25, reason: "missing" }); mv("06-30", "down", { car_id: "E", qty: 120, amount: 110, reason: "slow" }); mv("06-30", "down", { car_id: "K2", qty: 165, amount: 250, reason: "slow" }); mv("06-30", "down", { car_id: "G", qty: 40, amount: 150, reason: "customs" });
  return b;
}
const near = (a: number, z: number, what = "", by = 0.01) => assert.ok(Math.abs(a - z) <= by, `${what}: ${a} is not ${z}`);
test("the 20 lakh simulation gives the same profit, leaks and balances", () => {
  const b = simulation(), c = calc(b, YEAR + "06-30"), r = report(c), L = Object.fromEntries(r.leaks.map((l) => [l.k, l.v])), P = Object.fromEntries(r.products.map((p) => [p.name, p.v]));
  near(r.sales, 2657650, "sales"); near(c.t.profit, 179957, "profit", 1);
  near(c.have.cash, 1582404, "cash", 1); near(c.have.courier, 177603, "courier", 1); near(c.have.stock, 318950, "stock"); near(c.have.equip, 45000, "equipment"); near(c.have.custDue, 0, "due"); near(c.have.supAdv, 0); assert.deepEqual(c.owe, { supDue: 0, loan: 0, custAdv: 0, people: 0 });
  // The simulation also blames customs for ৳450 on each of 80 sold G, against a planned cost. The app has no plan to compare with, so it counts the real ৳100 loss on each as sold below cost.
  for (const [k, v] of Object.entries({ L_slow: 63450 + 80 * 100, L_supplier: 64800, L_customs: 6000, deliv: 41230, L_refused: 18810, L_return: 9916, L_damage: 6900, L_missing: 6000, L_bad: 6000, L_fake: 1818 })) near(L[k], v, k);
  near(P.A2, 41650, "A2"); near(P.D, 34200, "D"); near(P.G, -14000, "G"); near(P.New, -60000, "supplier"); near(P.K2, -25500, "K2"); near(r.lines.clothing.sales, 604250, "clothing");
  const s = split(c), one = s.people[0]; near(one.now, (c.t.profit * 33.6) / 100 - 41000, "partner one"); near(s.kept, c.t.profit * 0.2, "kept");
  const all = b.orders.map((o) => o.ordered_on.slice(0, 7)); near([...new Set([...all, ...c.entries.map((e) => e.m)])].reduce((a, m) => a + report(c, m).profit, 0), c.t.profit, "months add up");
});
// What the business has must equal what it owes, plus what the owners put in and did not take, plus profit.
const balanced = (b: Book, now?: string) => { const c = calc(b, now), h = Object.values(c.have).reduce((a, x) => a + x, 0), o = Object.values(c.owe).reduce((a, x) => a + x, 0); near(h, o + c.people.reduce((a, p) => a + p.put - p.took, 0) + c.t.profit, "balance"); };
test("the two sides match after every single event", () => {
  const b = simulation(); balanced(b, YEAR + "06-30"); balanced(base); for (let i = 1; i <= b.moves.length; i++) balanced({ ...b, moves: b.moves.slice(0, i) }, YEAR + "03-15"); for (let i = 0; i < b.lots.length; i++) balanced({ ...b, lots: b.lots.slice(0, i) }); for (const status of ["prebooked", "sold", "cancelled", "returned"] as const) balanced({ ...b, items: b.items.map((x) => ({ ...x, status })) });
});
test("a loss is shared by money put in", () => {
  const b = { ...emptyBook(), people: [{ id: "a", name: "A", role: "partner" as const, share: 10 }, { id: "z", name: "Z", role: "investor" as const, share: 90 }], moves: [["a", 300], ["z", 100]].map(([p, amount]) => ({ id: uid(), kind: "put_in" as Kind, on_date: "2026-01-01", ...none, person_id: p as string, amount: amount as number })), costs: [{ id: "x", what: "", type: "other", amount: 100, spent_on: "2026-01-01" }] };
  assert.deepEqual(split(calc(b)).people.map((p) => p.part), [-75, -25]);
});
test("undoing a deleted order brings its returns and refunds back", () => { const b = simulation(), id = b.moves.find((m) => m.kind === "refund")!.order_id!, p = { del: { orders: [id] } }; assert.deepEqual(sorted(applyPatch(applyPatch(b, p), invert(b, p))), sorted(b)); });
