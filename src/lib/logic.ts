// The rules of the book: rows in, totals out. No screen or database code here.
export type Stage = "upcoming" | "shipping" | "stock";
export type Status = "prebooked" | "sold" | "delivered" | "cancelled";
export type Car = { id: string; name: string; brand: string; price: number };
export type Lot = { id: string; car_id: string; qty: number; cost: number; stage: Stage; bought_on: string };
export type Order = { id: string; customer: string; note: string; ordered_on: string };
export type Item = { id: string; order_id: string; car_id: string | null; name: string; qty: number; price: number; status: Status };
export type Payment = { id: string; order_id: string; amount: number; paid_on: string };
export type Cost = { id: string; what: string; type: string; amount: number; spent_on: string };
export type Book = { cars: Car[]; lots: Lot[]; orders: Order[]; items: Item[]; payments: Payment[]; costs: Cost[] };
export type Table = keyof Book;
export type Patch = { [T in Table]?: Book[T] } & { del?: { [T in Table]?: string[] } };
export const TABLES: Table[] = ["cars", "lots", "orders", "items", "payments", "costs"];
export const emptyBook = (): Book => ({ cars: [], lots: [], orders: [], items: [], payments: [], costs: [] });

type Row = { id: string };
const rowsOf = (x: Partial<Book>, t: Table) => (x[t] ?? []) as Row[];
const children: [Table, Table, string][] = [["cars", "lots", "car_id"], ["orders", "items", "order_id"], ["orders", "payments", "order_id"]];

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

export type CarX = Car & { lots: Lot[]; arrived: number; shipping: number; upcoming: number; pre: number; sold: number; delivered: number; avg: number; hand: number; free: number };
export type OrderX = Order & { items: Item[]; pays: Payment[]; total: number; paid: number; due: number; over: number };
const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((n, x) => n + f(x), 0);
const group = <T,>(a: T[], f: (x: T) => string) => { const m = new Map<string, T[]>(); for (const x of a) { const k = f(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]); } return m; };

export function calc(b: Book) {
  const t = { stock: 0, shipping: 0, upcoming: 0, bought: 0, sold: 0, sales: 0, pre: 0, todo: 0, delivered: 0, due: 0, duePre: 0, received: 0, carSpend: 0, other: 0, spent: 0, cogs: 0, noCost: 0 };
  const months = new Map<string, { in: number; out: number }>(), cars = new Map<string, CarX>(), owes = new Map<string, { name: string; due: number }>();
  const month = (d: string) => { const k = d.slice(0, 7); let m = months.get(k); if (!m) months.set(k, (m = { in: 0, out: 0 })); return m; };
  const lots = group(b.lots, (l) => l.car_id), items = group(b.items, (i) => i.order_id), pays = group(b.payments, (p) => p.order_id);
  for (const c of b.cars) {
    const ls = lots.get(c.id) ?? [], at = (s: Stage) => sum(ls.filter((l) => l.stage === s), (l) => l.qty), priced = ls.filter((l) => l.cost > 0);
    cars.set(c.id, { ...c, lots: ls, arrived: at("stock"), shipping: at("shipping"), upcoming: at("upcoming"), pre: 0, sold: 0, delivered: 0, hand: 0, free: 0, avg: priced.length ? sum(priced, (l) => l.qty * l.cost) / sum(priced, (l) => l.qty) : 0 });
    // Upcoming cars are only planned, so they are not money spent yet.
    for (const l of ls) if (l.stage !== "upcoming") { t.bought += l.qty; const v = l.qty * l.cost; t.carSpend += v; if (v) month(l.bought_on).out += v; }
  }
  const orders: OrderX[] = b.orders.map((o) => {
    const its = items.get(o.id) ?? [], ps = pays.get(o.id) ?? [];
    let total = 0, preValue = 0;
    for (const i of its) {
      if (i.status === "cancelled") continue;
      const v = i.qty * i.price, c = i.car_id ? cars.get(i.car_id) : undefined;
      total += v;
      if (i.status === "prebooked") { t.pre += i.qty; preValue += v; if (c) c.pre += i.qty; continue; }
      t.sold += i.qty; t.sales += v;
      if (c?.avg) t.cogs += c.avg * i.qty; else t.noCost += i.qty;
      if (i.status === "delivered") { t.delivered += i.qty; if (c) c.delivered += i.qty; } else { t.todo += i.qty; if (c) c.sold += i.qty; }
    }
    const paid = sum(ps, (p) => p.amount), due = Math.max(0, total - paid);
    for (const p of ps) month(p.paid_on).in += p.amount;
    t.received += paid; t.due += due; t.duePre += Math.min(due, preValue);
    if (due) { const k = key(o.customer), w = owes.get(k); if (w) w.due += due; else owes.set(k, { name: o.customer, due }); }
    return { ...o, items: its, pays: ps, total, paid, due, over: Math.max(0, paid - total) };
  });
  for (const c of cars.values()) {
    c.hand = c.arrived - c.delivered; c.free = c.arrived + c.shipping + c.upcoming - c.pre - c.sold - c.delivered;
    t.stock += Math.max(0, c.hand); t.shipping += c.shipping; t.upcoming += c.upcoming;
  }
  for (const c of b.costs) { t.other += c.amount; month(c.spent_on).out += c.amount; }
  t.spent = t.carSpend + t.other;
  return {
    t, cars, orders: orders.sort((a, z) => z.ordered_on.localeCompare(a.ordered_on) || a.customer.localeCompare(z.customer)),
    carList: [...cars.values()].sort((a, z) => a.name.localeCompare(z.name)),
    owes: [...owes.values()].sort((a, z) => z.due - a.due), months: [...months].sort((a, z) => z[0].localeCompare(a[0])),
  };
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
