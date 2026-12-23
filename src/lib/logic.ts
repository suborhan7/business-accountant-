// The rules of the book: rows in, totals out. No screen or database code here.
export type Stage = "upcoming" | "shipping" | "stock";
export type Status = "prebooked" | "sold" | "delivered" | "cancelled" | "returned";
export type Line = "diecast" | "clothing";
// Optional fields are blank, zero or false in the database when left out.
export type Car = { id: string; name: string; brand: string; price: number; line?: Line; /** One clothing design. Each size of it is its own Car. */ grp?: string };
export type Lot = { id: string; car_id: string; qty: number; cost: number; stage: Stage; bought_on: string; supplier?: string; /** Not paid when bought: still owed, or covered by an earlier advance. */ due?: number; /** The partner whose own goods these were. */ person_id?: string | null };
export type Order = { id: string; customer: string; note: string; ordered_on: string; ship_charge?: number; ship_fee?: number; /** The courier collects what is due. */ cod?: boolean };
export type Item = { id: string; order_id: string; car_id: string | null; name: string; qty: number; price: number; status: Status };
export type Payment = { id: string; order_id: string; amount: number; paid_on: string; via?: "cash" | "courier" };
export type Cost = { id: string; what: string; type: string; amount: number; spent_on: string; line?: Line | ""; months?: number; /** The partner who paid it personally. */ person_id?: string | null };
export type Person = { id: string; name: string; role: "partner" | "investor"; share: number };
/**
 * put_in, take: a person's money in or out. take_goods: a person keeps qty of a car. repay: gives back a cost they paid personally.
 * loan_in, loan_out: amount borrowed or given back, extra is the added charge. sup_pay, sup_back, sup_lost: money to, back from, or lost with a supplier.
 * lose: qty of a car is gone, amount came back, extra was paid on top. down: qty of a car is worth amount less each, while it is unsold.
 * fee: extra courier money lost on an order. refund: money given back. allow: price cut after the sale. bad: due that will never come. kept: advance kept after a cancel.
 * courier_in: the courier handed over amount and held back extra as its charge.
 */
export type Kind = "put_in" | "take" | "take_goods" | "repay" | "loan_in" | "loan_out" | "sup_pay" | "sup_back" | "sup_lost" | "lose" | "down" | "fee" | "refund" | "allow" | "bad" | "kept" | "courier_in";
export type Move = { id: string; kind: Kind; on_date: string; amount: number; extra: number; qty: number; person_id: string | null; car_id: string | null; order_id: string | null; party: string; reason: string; note: string };
export type Book = { cars: Car[]; lots: Lot[]; orders: Order[]; items: Item[]; payments: Payment[]; costs: Cost[]; people: Person[]; moves: Move[] };
export type Table = keyof Book;
export type Patch = { [T in Table]?: Book[T] } & { del?: { [T in Table]?: string[] } };
export const TABLES: Table[] = ["cars", "lots", "orders", "items", "payments", "costs", "people", "moves"];
export const emptyBook = (): Book => ({ cars: [], lots: [], orders: [], items: [], payments: [], costs: [], people: [], moves: [] });
export const alive = (s: Status) => s !== "cancelled" && s !== "returned";

type Row = { id: string };
const rowsOf = (x: Partial<Book>, t: Table) => (x[t] ?? []) as Row[];
const children: [Table, Table, string][] = [["cars", "lots", "car_id"], ["orders", "items", "order_id"], ["orders", "payments", "order_id"], ["orders", "moves", "order_id"], ["cars", "moves", "car_id"]];

/** The book after a patch, matching what the database's save() does. */
export function applyPatch(b: Book, p: Patch): Book {
  const out = {} as Record<Table, Row[]>;
  for (const t of TABLES) {
    const del = new Set(p.del?.[t]), up = new Map(rowsOf(p, t).map((r) => [r.id, r]));
    out[t] = rowsOf(b, t).filter((r) => !del.has(r.id)).map((r) => { const n = up.get(r.id); up.delete(r.id); return n ?? r; }).concat([...up.values()]);
  }
  for (const [parent, child, fk] of children) {
    const gone = new Set(p.del?.[parent]);
    if (gone.size) out[child] = out[child].filter((r) => !gone.has((r as never)[fk]));
  }
  const goneCars = new Set(p.del?.cars);
  if (goneCars.size) out.items = (out.items as Item[]).map((i) => (i.car_id && goneCars.has(i.car_id) ? { ...i, car_id: null } : i));
  return out as unknown as Book;
}

/** The patch that puts everything back as it was. This is what Undo saves. */
export function invert(b: Book, p: Patch): Patch {
  const up = {} as Record<Table, Map<string, Row>>, del: Partial<Record<Table, string[]>> = {};
  for (const t of TABLES) {
    const had = new Map(rowsOf(b, t).map((r) => [r.id, r]));
    up[t] = new Map();
    for (const { id } of rowsOf(p, t)) { const old = had.get(id); if (old) up[t].set(id, old); else (del[t] ??= []).push(id); }
    for (const id of p.del?.[t] ?? []) { const old = had.get(id); if (old) up[t].set(id, old); }
  }
  for (const [parent, child, fk] of children) {
    const gone = new Set(p.del?.[parent]);
    for (const r of rowsOf(b, child)) if (gone.has((r as never)[fk])) up[child].set(r.id, r);
  }
  const goneCars = new Set(p.del?.cars);
  for (const i of b.items) if (i.car_id && goneCars.has(i.car_id)) up.items.set(i.id, i);
  return { ...Object.fromEntries(TABLES.map((t) => [t, [...up[t].values()]])), del } as Patch;
}

/** Accepts 1,200, ৳1200 and Bangla digits. Blank or nonsense is 0. */
export const num = (v: unknown) => {
  const s = String(v ?? "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[^\d.]/g, "");
  const n = parseFloat(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
export const int = (v: unknown) => Math.floor(num(v));
export const key = (s: unknown) => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

export type CarX = Car & { lots: Lot[]; arrived: number; shipping: number; upcoming: number; pre: number; sold: number; delivered: number; /** Lost, given away or kept by a partner. */ gone: number; avg: number; hand: number; free: number };
export type OrderX = Order & { items: Item[]; pays: Payment[]; moves: Move[]; total: number; paid: number; due: number; over: number; preValue: number };
/** One amount that changes profit. v is above zero for income and below zero for a cost. */
export type Entry = { m: string; acc: string; v: number; line: Line | ""; grp: string };
export type PersonX = Person & { put: number; took: number; owed: number };
const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((n, x) => n + f(x), 0);
const group = <T,>(a: T[], f: (x: T) => string) => { const m = new Map<string, T[]>(); for (const x of a) { const k = f(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); } return m; };
const add = <K,>(m: Map<K, number>, k: K, v: number) => m.set(k, (m.get(k) ?? 0) + v);
const monthNo = (d: string) => +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1;
const monthKey = (n: number) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
const thisDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function calc(b: Book, now = thisDay()) {
  const t = { stock: 0, shipping: 0, upcoming: 0, bought: 0, sold: 0, sales: 0, pre: 0, todo: 0, delivered: 0, due: 0, duePre: 0, received: 0, carSpend: 0, other: 0, spent: 0, noCost: 0, profit: 0 };
  // What the business has (cash, courier, custDue, stock, equip) and owes (custAdv). Suppliers, loans and people are kept by name.
  const have = { cash: 0, courier: 0, custDue: 0, stock: 0, supAdv: 0, equip: 0 }, owe = { supDue: 0, loan: 0, custAdv: 0, people: 0 };
  const months = new Map<string, { in: number; out: number }>(), cars = new Map<string, CarX>(), owes = new Map<string, { name: string; due: number }>(), entries: Entry[] = [];
  const sup = new Map<string, number>(), loans = new Map<string, number>(), names = new Map<string, string>(), people = new Map<string, PersonX>(b.people.map((p) => [p.id, { ...p, put: 0, took: 0, owed: 0 }]));
  const named = (s: string) => { const k = key(s); if (!names.has(k)) names.set(k, s.trim()); return k; };
  const month = (d: string) => { const k = d.slice(0, 7); let m = months.get(k); if (!m) months.set(k, (m = { in: 0, out: 0 })); return m; };
  const got = (d: string, v: number) => { have.cash += v; t.received += v; month(d).in += v; }, paid = (d: string, v: number) => { have.cash -= v; t.spent += v; month(d).out += v; };
  const pl = (d: string, acc: string, v: number, line: Line | "" = "", grp = "") => { if (v) { entries.push({ m: d.slice(0, 7), acc, v, line, grp }); t.profit += v; } };
  const person = (id: string | null | undefined) => (id ? people.get(id) : undefined);
  const lots = group(b.lots, (l) => l.car_id), items = group(b.items, (i) => i.order_id), pays = group(b.payments, (p) => p.order_id), moves = group(b.moves, (m) => m.order_id ?? "");
  const where = (c?: CarX): [Line | "", string] => (c ? [c.line ?? "diecast", c.grp || c.name] : ["", ""]);

  for (const c of b.cars) {
    const ls = lots.get(c.id) ?? [], at = (s: Stage) => sum(ls.filter((l) => l.stage === s), (l) => l.qty);
    // Planned pieces only set the cost while nothing has been bought yet.
    const costed = ls.filter((l) => l.cost > 0), real = costed.filter((l) => l.stage !== "upcoming"), priced = real.length ? real : costed;
    cars.set(c.id, { ...c, lots: ls, arrived: at("stock"), shipping: at("shipping"), upcoming: at("upcoming"), pre: 0, sold: 0, delivered: 0, gone: 0, hand: 0, free: 0, avg: priced.length ? sum(priced, (l) => l.qty * l.cost) / sum(priced, (l) => l.qty) : 0 });
    // Upcoming cars are only planned, so they are not money spent yet.
    for (const l of ls) if (l.stage !== "upcoming") {
      const v = l.qty * l.cost, p = person(l.person_id), due = Math.min(v, l.due ?? 0);
      t.bought += l.qty; have.stock += v;
      if (p) { p.put += v; continue; }
      if (v - due) { paid(l.bought_on, v - due); t.carSpend += v - due; }
      if (due) add(sup, named(l.supplier ?? ""), -due);
    }
  }
  const orders: OrderX[] = b.orders.map((o) => {
    const its = items.get(o.id) ?? [], ps = pays.get(o.id) ?? [], ms = moves.get(o.id) ?? [], d = o.ordered_on, first = where(cars.get(its.find((i) => i.car_id)?.car_id ?? ""));
    let sales = 0, preValue = 0, sold = false;
    for (const i of its) {
      if (!alive(i.status)) continue;
      const v = i.qty * i.price, c = i.car_id ? cars.get(i.car_id) : undefined;
      if (i.status === "prebooked") { t.pre += i.qty; preValue += v; if (c) c.pre += i.qty; continue; }
      sold = true; sales += v; t.sold += i.qty; t.sales += v; pl(d, "sales", v, ...where(c));
      if (c?.avg) { pl(d, "goods", -c.avg * i.qty, ...where(c)); have.stock -= c.avg * i.qty; } else t.noCost += i.qty;
      if (i.status === "delivered") { t.delivered += i.qty; if (c) c.delivered += i.qty; } else { t.todo += i.qty; if (c) c.sold += i.qty; }
    }
    // The delivery charge is earned with the sale. Until then it is part of what a pre-booking will pay.
    const charge = o.ship_charge ?? 0, fee = o.ship_fee ?? 0;
    if (sold) { sales += charge; pl(d, "delivIn", charge, first[0]); } else if (preValue) preValue += charge;
    for (const p of ps) if (p.via === "courier") have.courier += p.amount; else got(p.paid_on, p.amount);
    // A courier that collects the money keeps its own charge from it.
    if (fee) { pl(d, "courier", -fee, first[0]); if (ps.some((p) => p.via === "courier")) have.courier -= fee; else paid(d, fee); }
    const of = (k: Kind) => sum(ms.filter((m) => m.kind === k), (m) => m.amount);
    const net = sum(ps, (p) => p.amount) - of("refund") - of("kept"), less = of("allow") + of("bad"), left = sales - less - net;
    if (left > 0) have.custDue += left; else owe.custAdv -= left;
    const total = sales + preValue - less, due = Math.max(0, total - net);
    t.due += due; t.duePre += Math.min(due, preValue);
    if (due) { const k = key(o.customer), w = owes.get(k); if (w) w.due += due; else owes.set(k, { name: o.customer, due }); }
    return { ...o, items: its, pays: ps, moves: ms, total, paid: net, due, over: Math.max(0, net - total), preValue };
  });

  const downs: Move[] = [], lineOf = new Map(b.orders.map((o) => [o.id, where(cars.get((items.get(o.id) ?? []).find((i) => i.car_id)?.car_id ?? ""))[0]]));
  for (const m of [...b.moves].sort((a, z) => a.on_date.localeCompare(z.on_date))) {
    const d = m.on_date, a = m.amount, p = person(m.person_id), c = m.car_id ? cars.get(m.car_id) : undefined, line = lineOf.get(m.order_id ?? "") ?? "";
    switch (m.kind) {
      case "put_in": have.cash += a; if (p) p.put += a; break;
      case "take": have.cash -= a; if (p) p.took += a; break;
      case "repay": have.cash -= a; if (p) p.owed -= a; break;
      case "take_goods": if (c) { c.gone += m.qty; have.stock -= c.avg * m.qty; if (p) p.took += c.avg * m.qty; } break;
      case "loan_in": have.cash += a; add(loans, named(m.party), a); break;
      case "loan_out": have.cash -= a; add(loans, named(m.party), -a); if (m.extra) { paid(d, m.extra); pl(d, "interest", -m.extra); } break;
      case "sup_pay": have.cash -= a; t.spent += a; month(d).out += a; add(sup, named(m.party), a); break;
      case "sup_back": have.cash += a; t.spent -= a; month(d).out -= a; add(sup, named(m.party), -a); break;
      case "sup_lost": add(sup, named(m.party), -a); pl(d, "L_supplier", -a, "", m.party.trim()); break;
      case "lose": if (c) { c.gone += m.qty; have.stock -= c.avg * m.qty; if (a) got(d, a); if (m.extra) paid(d, m.extra); pl(d, m.reason === "gift" ? "gift" : LOSS[m.reason] ?? "L_damage", a - m.extra - c.avg * m.qty, ...where(c)); } break;
      case "down": downs.push(m); break;
      case "fee": paid(d, a); pl(d, LOSS[m.reason] ?? "L_return", -a, line); break;
      case "refund": got(d, -a); break;
      case "allow": pl(d, "L_return", -a, line); break;
      case "bad": pl(d, "L_bad", -a, line); break;
      case "kept": pl(d, "kept", a, line); break;
      case "courier_in": got(d, a); have.courier -= a + m.extra; pl(d, "courier", -m.extra); break;
    }
  }
  for (const c of cars.values()) {
    c.hand = c.arrived - c.delivered - c.gone; c.free = c.arrived + c.shipping + c.upcoming - c.pre - c.sold - c.delivered - c.gone;
    t.stock += Math.max(0, c.hand); t.shipping += c.shipping; t.upcoming += c.upcoming;
  }
  // A lower value counts only for pieces still unsold. Once sold, the sale itself shows the loss.
  const unsold = new Map([...cars.values()].map((c) => [c.id, Math.max(0, c.hand - c.sold)]));
  for (const m of downs.reverse()) {
    const c = cars.get(m.car_id ?? ""); if (!c) continue;
    const q = Math.min(m.qty, unsold.get(c.id)!), v = q * Math.min(m.amount, c.avg); unsold.set(c.id, unsold.get(c.id)! - q);
    have.stock -= v; pl(m.on_date, LOSS[m.reason] ?? "L_slow", -v, ...where(c));
  }
  for (const c of b.costs) {
    const p = person(c.person_id), n = c.months ?? 1, from = monthNo(c.spent_on), used = Math.min(n, Math.max(1, monthNo(now) - from + 1));
    t.other += c.amount; if (p) p.owed += c.amount; else paid(c.spent_on, c.amount);
    for (let i = 0; i < used; i++) pl(monthKey(from + i) + "-01", "c_" + c.type, -c.amount / n, c.line ?? "");
    have.equip += (c.amount * (n - used)) / n;
  }
  for (const v of sup.values()) if (v > 0) have.supAdv += v; else owe.supDue -= v;
  for (const v of loans.values()) owe.loan += v;
  for (const p of people.values()) owe.people += p.owed;
  const list = (m: Map<string, number>) => [...m].filter(([, v]) => Math.abs(v) >= 0.005).map(([k, v]) => ({ name: names.get(k) ?? "", v }));
  return {
    t, cars, entries, have, owe, people: [...people.values()], suppliers: list(sup), loans: list(loans), orders: orders.sort((a, z) => z.ordered_on.localeCompare(a.ordered_on) || a.customer.localeCompare(z.customer)),
    carList: [...cars.values()].sort((a, z) => a.name.localeCompare(z.name)),
    owes: [...owes.values()].sort((a, z) => z.due - a.due), months: [...months].sort((a, z) => z[0].localeCompare(a[0])),
  };
}
const LOSS: Record<string, string> = { short: "L_supplier", damage: "L_damage", courier: "L_damage", fake: "L_fake", missing: "L_missing", slow: "L_slow", customs: "L_customs", refused: "L_refused", return: "L_return", exchange: "L_return", wrong: "L_return" };

/** What each person may take now. A profit follows the agreed shares; a loss follows the money each one put in. */
export function split(c: Calc) {
  const P = c.t.profit, put = sum(c.people, (p) => p.put), shares = sum(c.people, (p) => p.share);
  const people = c.people.map((p) => { const part = P >= 0 ? (P * p.share) / 100 : put ? (P * p.put) / put : shares ? (P * p.share) / shares : 0; return { ...p, part, now: part - p.took }; });
  return { people, kept: P - sum(people, (p) => p.part) };
}
export const LEAKS = ["L_slow", "L_supplier", "L_customs", "deliv", "L_refused", "L_return", "L_damage", "L_missing", "L_bad", "L_fake"] as const;
/** Profit for one month, or for all time when m is empty: totals, leaks, products and business lines. */
export function report(c: Calc, m = "") {
  const es = m ? c.entries.filter((e) => e.m === m) : c.entries, acc = new Map<string, number>(), products = new Map<string, { name: string; line: Line | ""; v: number; sales: number }>(), lines = { diecast: { sales: 0, direct: 0, shared: 0 }, clothing: { sales: 0, direct: 0, shared: 0 } };
  let shared = 0;
  for (const e of es) {
    add(acc, e.acc, e.v);
    if (e.line) { lines[e.line].direct += e.v; if (e.acc === "sales") lines[e.line].sales += e.v; } else shared += e.v;
    if (e.grp) { const k = e.line + "|" + key(e.grp), p = products.get(k) ?? { name: e.grp, line: e.line, v: 0, sales: 0 }; p.v += e.v; if (e.acc === "sales") p.sales += e.v; products.set(k, p); }
  }
  const sales = lines.diecast.sales + lines.clothing.sales, of = (k: string) => acc.get(k) ?? 0;
  for (const l of Object.values(lines)) l.shared = sales ? (shared * l.sales) / sales : 0;
  const leaks = LEAKS.map((k) => ({ k, v: k === "deliv" ? Math.max(0, -of("courier") - of("delivIn")) : -of(k) }));
  // Goods sold under what they cost are a leak too, although profit already shows them inside the cost of goods.
  let below = 0;
  for (const o of c.orders) if (!m || o.ordered_on.startsWith(m)) for (const i of o.items) if (i.status === "sold" || i.status === "delivered") { const x = c.cars.get(i.car_id ?? ""); if (x) below += Math.max(0, x.avg - i.price) * i.qty; }
  leaks[0].v += below;
  return { sales: of("sales"), profit: sum(es, (e) => e.v), acc, lines, products: [...products.values()].sort((a, z) => z.v - a.v), leaks: leaks.filter((l) => l.v >= 0.5).sort((a, z) => z.v - a.v) };
}
export type Calc = ReturnType<typeof calc>;

// ---------- bringing in an old Google Sheet ----------
export function parseTable(text: string): string[][] {
  const sep = text.includes("\t") ? "\t" : ",", rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && !cell) q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  row.push(cell); rows.push(row);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}
export type Col = "" | "name" | "qty" | "cost" | "price" | "customer" | "status" | "paid";
export function guessCols(rows: string[][]): { header: boolean; cols: Col[] } {
  const tests: [Col, RegExp][] = [["customer", /customer|buyer|client|কাস্টমার|ক্রেতা/i], ["status", /status|stage|অবস্থা/i], ["qty", /qty|quantity|pcs|piece|stock|পিস/i], ["cost", /buy|cost|purchase|কেনা/i], ["paid", /paid|advance|পেইড/i], ["price", /price|sell|sale|rate|দাম/i], ["name", /name|model|car|product|item|গাড়ি|নাম/i]];
  const n = Math.max(0, ...rows.map((r) => r.length)), used = new Set<Col>();
  const cols: Col[] = Array.from({ length: n }, (_, i) => { const hit = tests.find(([k, re]) => !used.has(k) && re.test(rows[0]?.[i] ?? "")); if (hit) used.add(hit[0]); return hit?.[0] ?? ""; });
  if (used.size > 1 || (used.size === 1 && rows.length > 1 && !rows[0].some((c) => /\d/.test(c)))) return { header: true, cols };
  const wordy = (i: number) => rows.filter((r) => /deliver|stock|sold|book|ship|upcoming/i.test(r[i] ?? "")).length > rows.length / 2;
  return { header: false, cols: cols.map((_, i) => (i === 0 ? "name" : wordy(i) ? "status" : "")) };
}
/** One status word from an old sheet gives a stage for the pieces and, if somebody bought them, a status for the order. */
export function readStatus(s: string, hasCustomer: boolean) {
  const o: Status | "" = /cancel/i.test(s) ? "cancelled" : /pre.?(book|order)|book/i.test(s) ? "prebooked" : /pending|baki|বাকি|not deliv|undeliv|to deliver/i.test(s) ? "sold" : /deliver/i.test(s) ? "delivered" : /sold|sale|sell/i.test(s) ? "sold" : "";
  const g: Stage | "" = /upcoming|soon|next/i.test(s) ? "upcoming" : /ship|arriv|transit|coming|on the way/i.test(s) ? "shipping" : /stock/i.test(s) ? "stock" : "";
  return {
    stage: (g || (o === "prebooked" ? "upcoming" : "stock")) as Stage,
    status: (hasCustomer ? o || (g === "upcoming" || g === "shipping" ? "prebooked" : "sold") : "") as Status | "",
    orphan: !hasCustomer && ["sold", "delivered", "prebooked"].includes(o),
  };
}
export function readRows(rows: string[][], cols: Col[]) {
  const out = []; let skipped = 0;
  for (const r of rows) {
    const g = (k: Col) => { const i = cols.indexOf(k); return i < 0 ? "" : (r[i] ?? ""); };
    const name = g("name").trim(), customer = g("customer").trim(), qty = g("qty") === "" ? 1 : int(g("qty"));
    if (!name || /^(grand )?total/i.test(name) || qty < 1) { skipped++; continue; }
    out.push({ name, customer, qty, cost: num(g("cost")), price: num(g("price")), paid: num(g("paid")), ...readStatus(g("status"), !!customer) });
  }
  return { rows: out, skipped };
}
export function importPatch(b: Book, rows: ReturnType<typeof readRows>["rows"], deliveredPaid: boolean, today: string, uid: () => string): Patch {
  const known = new Map(b.cars.map((c) => [key(c.name), c])), cars = new Map<string, Car>(), lots = new Map<string, Lot>(), orders = new Map<string, Order>(), items: Item[] = [], payments: Payment[] = [];
  for (const r of rows) {
    const k = key(r.name); let c = known.get(k) ?? cars.get(k);
    if (!c) cars.set(k, (c = { id: uid(), name: r.name, brand: "", price: r.price }));
    else if (!c.price && r.price) cars.set(k, (c = { ...c, price: r.price }));
    if (known.has(k)) known.set(k, c);
    const lk = `${c.id}|${r.stage}|${r.cost}`, l = lots.get(lk);
    if (l) l.qty += r.qty; else lots.set(lk, { id: uid(), car_id: c.id, qty: r.qty, cost: r.cost, stage: r.stage, bought_on: today });
    if (!r.customer || !r.status) continue;
    const ck = key(r.customer); let o = orders.get(ck);
    if (!o) orders.set(ck, (o = { id: uid(), customer: r.customer, note: "", ordered_on: today }));
    items.push({ id: uid(), order_id: o.id, car_id: c.id, name: c.name, qty: r.qty, price: r.price, status: r.status });
    const amount = r.paid || (deliveredPaid && r.status === "delivered" ? r.qty * r.price : 0);
    if (amount) payments.push({ id: uid(), order_id: o.id, amount, paid_on: today });
  }
  return { cars: [...cars.values()], lots: [...lots.values()], orders: [...orders.values()], items, payments };
}
