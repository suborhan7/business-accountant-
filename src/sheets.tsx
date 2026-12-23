import { useEffect, useMemo, useState } from "react";
import * as api from "#api";
import { today, useI18n, type Key } from "./lib/i18n";
import { guessCols, importPatch, int, key, num, parseTable, readRows, type Col, type Item, type Lot, type Patch, type Payment, type Stage, type Status } from "./lib/logic";
import { Form, Icon, Inp, Pick, Pill, Seg, Sheet, statusKey, useApp, useInstall, type SheetState } from "./ui";
import { useDeliver } from "./pages";

const uid = () => crypto.randomUUID(), str = (n?: number) => (n ? String(n) : "");
const useClose = () => { const { open } = useApp(); return () => open(null); };
const STAGES: Stage[] = ["stock", "shipping", "upcoming"], stageKey: Record<Stage, Key> = { stock: "inStock", shipping: "shipping", upcoming: "upcoming" };
const STATUSES: Status[] = ["prebooked", "sold", "delivered", "cancelled"];

export function Sheets({ s }: { s: SheetState }) {
  switch (s.k) {
    case "add": return <AddMenu />; case "account": return <Account />; case "paste": return <Paste />; case "cost": return <CostForm id={s.id} />;
    case "car": return <CarView id={s.id} />; case "carForm": return <CarForm id={s.id} />; case "move": return <Move id={s.id} />;
    case "order": return <OrderView id={s.id} />; case "orderForm": return <OrderForm id={s.id} car={s.car} />; case "pay": return <Pay id={s.id} />;
  }
}
function AddMenu() {
  const { open } = useApp(), { t } = useI18n();
  const go: [string, Key, SheetState][] = [["orders", "newOrder", { k: "orderForm" }], ["cars", "newCar", { k: "carForm" }], ["money", "newCost", { k: "cost" }], ["sheet", "paste", { k: "paste" }]];
  return <Sheet title={t("add")} onClose={useClose()}><div className="menu">{go.map(([i, k, s]) => <button key={k} onClick={() => open(s)}><Icon n={i} />{t(k)}</button>)}</div></Sheet>;
}

function CarView({ id }: { id: string }) {
  const { c, open } = useApp(), { t, tk, n } = useI18n(), x = c.cars.get(id), close = useClose();
  if (!x) return null;
  const who = c.orders.flatMap((o) => o.items.filter((i) => i.car_id === id).map((i) => ({ o, i })));
  const cells: [Key, number][] = [["inStock", Math.max(0, x.hand)], ["shipping", x.shipping], ["upcoming", x.upcoming], ["prebooked", x.pre], ["toDeliver", x.sold], ["delivered", x.delivered]];
  return <Sheet title={x.name} onClose={close}><div className="sbody">
    <p className="sub">{[x.brand, x.price ? tk(x.price) : t("noPrice")].filter(Boolean).join(" · ")}</p>
    {x.free < 0 && <p className="err">{t("shortBy", { n: -x.free })}</p>}{x.free >= 0 && x.hand < 0 && <p className="err">{t("notArrived", { n: -x.hand })}</p>}
    <dl className="stats six">{cells.map(([k, v]) => <div key={k} className={v ? "" : "zero"}><dt>{t(k)}</dt><dd>{n(v)}</dd></div>)}</dl>
    <div className="acts"><button className="btn main" onClick={() => open({ k: "orderForm", car: id })}>{t("newOrder")}</button>{x.shipping + x.upcoming > 0 && <button className="btn" onClick={() => open({ k: "move", id })}>{t("arrived")}</button>}<button className="btn" onClick={() => open({ k: "carForm", id })}>{t("restock")}</button></div>
    <h3>{t("whoOrdered")}</h3>{!who.length && <p className="sub">{t("nobody")}</p>}
    <div className="card flat">{who.map(({ o, i }) => <button className="line" key={i.id} onClick={() => open({ k: "order", id: o.id })}><span className="grow"><b>{o.customer}</b><small>{n(i.qty)} × {tk(i.price)}</small></span><Pill s={i.status} /></button>)}</div>
  </div></Sheet>;
}

type LotF = { id: string; qty: string; cost: string; stage: Stage; bought_on: string };
function CarForm({ id }: { id?: string }) {
  const { c, commit } = useApp(), { t, tk } = useI18n(), close = useClose(), old = id ? c.cars.get(id) : undefined;
  const blank = (): LotF => ({ id: uid(), qty: "", cost: "", stage: "stock", bought_on: today() });
  const [f, setF] = useState({ name: old?.name ?? "", brand: old?.brand ?? "", price: str(old?.price) });
  const [lots, setLots] = useState<LotF[]>(old ? old.lots.map((l) => ({ ...l, qty: str(l.qty), cost: str(l.cost) })) : [blank()]);
  const put = (i: number, v: Partial<LotF>) => setLots(lots.map((l, j) => (j === i ? { ...l, ...v } : l)));
  const [more, setMore] = useState(!!id);
  const submit = async () => {
    const name = f.name.trim(); if (!name) return t("e_name");
    if (lots.some((l) => !int(l.qty))) return t("e_pieces");
    if (c.carList.some((x) => x.id !== id && key(x.name) === key(name))) return t("e_dup");
    const cid = id ?? uid(), keep: Lot[] = lots.filter((l) => int(l.qty) > 0).map((l) => ({ id: l.id, car_id: cid, qty: int(l.qty), cost: num(l.cost), stage: l.stage, bought_on: l.bought_on || today() }));
    // Orders carry the car's name, so a rename follows through to them.
    const items = old && old.name !== name ? c.orders.flatMap((o) => o.items).filter((i) => i.car_id === id).map((i) => ({ ...i, name })) : [];
    await commit({ cars: [{ id: cid, name, brand: f.brand.trim(), price: num(f.price) }], lots: keep, items, del: { lots: (old?.lots ?? []).filter((l) => !keep.some((k) => k.id === l.id)).map((l) => l.id) } }, "saved"); close();
  };
  const del = async () => { const used = c.orders.filter((o) => o.items.some((i) => i.car_id === id && i.status !== "cancelled")).length; if (used) return t("e_inuse", { n: used }); await commit({ del: { cars: [id!] } }, "deleted"); close(); };
  return <Sheet title={t(id ? "editCar" : "newCar")} onClose={close}><Form submit={submit} onDelete={id ? del : undefined}>
    <Inp label={t("carName")} v={f.name} set={(name) => setF({ ...f, name })} />
    <Inp label={t("sellPrice")} money v={f.price} set={(price) => setF({ ...f, price })} />
    {more && <Inp label={t("brand")} hint={t("optional")} v={f.brand} set={(brand) => setF({ ...f, brand })} />}
    <h3>{t("lots")}</h3>
    {lots.map((l, i) => <div className="box" key={l.id}><Seg label={t("where")} v={l.stage} set={(stage) => put(i, { stage })} opts={STAGES.map((s) => [s, t(stageKey[s])])} /><p className="sub">{t(("h_" + l.stage) as Key)}</p>
      <div className="two"><Inp label={t("pieces")} number v={l.qty} set={(qty) => put(i, { qty })} /><Inp label={t("costEach")} money v={l.cost} set={(cost) => put(i, { cost })} /></div>
      {int(l.qty) * num(l.cost) > 0 && <p className="sub">{t("buyTotal", { n: tk(int(l.qty) * num(l.cost)) })}</p>}
      <div className="two end">{more && <Inp label={t("boughtOn")} type="date" v={l.bought_on} set={(bought_on) => put(i, { bought_on })} />}<button type="button" className="btn text" onClick={() => setLots(lots.filter((_, j) => j !== i))}>{t("remove")}</button></div></div>)}
    <button type="button" className="btn" onClick={() => setLots([...lots, blank()])}>{t("addLot")}</button>{id && <p className="sub">{t("lotsHelp")}</p>}{!more && <button type="button" className="btn text" onClick={() => setMore(true)}>+ {t("more_car")}</button>}
  </Form></Sheet>;
}

function Move({ id }: { id: string }) {
  const { c, commit } = useApp(), { t } = useI18n(), close = useClose(), lots = (c.cars.get(id)?.lots ?? []).filter((l) => l.stage !== "stock");
  const [v, setV] = useState<Record<string, { n: string; to: Stage }>>(() => Object.fromEntries(lots.map((l) => [l.id, { n: String(l.qty), to: "stock" as Stage }])));
  const submit = async () => {
    const out: Lot[] = [];
    for (const l of lots) { const x = v[l.id]; if (!x) continue; const q = int(x.n); if (!q) continue; if (q > l.qty) return t("e_many");
      if (q === l.qty) out.push({ ...l, stage: x.to }); else out.push({ ...l, qty: l.qty - q }, { ...l, id: uid(), qty: q, stage: x.to }); }
    if (!out.length) return t("e_howmany"); await commit({ lots: out }, "saved"); close();
  };
  return <Sheet title={c.cars.get(id)?.name ?? ""} onClose={close}><Form submit={submit}>{lots.map((l) => { const x = v[l.id] ?? { n: "", to: "stock" as Stage }; return <div className="box" key={l.id}><b>{t(l.stage === "shipping" ? "nShip" : "nUp", { n: l.qty })}</b>
    <Inp label={t("howMany")} number v={x.n} set={(s) => setV({ ...v, [l.id]: { ...x, n: s } })} />{l.stage === "upcoming" && <Seg label={t("moveTo")} v={x.to} set={(to) => setV({ ...v, [l.id]: { ...x, to } })} opts={[["stock", t("inStock")], ["shipping", t("shipping")]]} />}</div>; })}</Form></Sheet>;
}

function OrderView({ id }: { id: string }) {
  const { c, commit, open, notify } = useApp(), { t, tk, n, day } = useI18n(), close = useClose(), { busy, deliver } = useDeliver(), [wait, setWait] = useState(false), o = c.orders.find((x) => x.id === id);
  if (!o) return null;
  const set = async (i: Item, status: Status) => { if (i.status === status) return; setWait(true); try { await commit({ items: [{ ...i, status }] }, "saved"); } catch { notify("e_save"); } setWait(false); };
  return <Sheet title={o.customer} onClose={close}><div className="sbody">
    <p className="sub">{[day(o.ordered_on), o.note].filter(Boolean).join(" · ")}</p>
    <dl className="stats three"><div><dt>{t("total")}</dt><dd>{tk(o.total)}</dd></div><div><dt>{t("received")}</dt><dd>{tk(o.paid)}</dd></div><div className={o.due ? "owe" : ""}><dt>{t("toCollect")}</dt><dd>{tk(o.due)}</dd></div></dl>
    {o.over > 0 && <p className="err">{t("refund", { n: tk(o.over) })}</p>}
    <div className="acts">{o.due > 0 && <button className="btn main" onClick={() => open({ k: "pay", id })}>{t("addPayment")}</button>}{o.items.some((i) => i.status === "sold") && <button className="btn" disabled={!!busy} onClick={() => deliver(o)}>{t("markDelivered")}</button>}<button className="btn" onClick={() => open({ k: "orderForm", id })}>{t("edit")}</button></div>
    {o.items.map((i) => <div className="box" key={i.id}><div className="otop"><b className="grow">{i.name}</b><span>{n(i.qty)} × {tk(i.price)}</span></div><fieldset disabled={wait}><Seg label={t("status")} v={i.status} set={(s) => set(i, s)} opts={STATUSES.map((s) => [s, t(statusKey[s])])} /></fieldset></div>)}
    {o.pays.length > 0 && <><h3>{t("moneyIn")}</h3><div className="card flat">{o.pays.map((p) => <div className="line" key={p.id}><span className="grow">{day(p.paid_on)}</span><em>{tk(p.amount)}</em></div>)}</div></>}
  </div></Sheet>;
}

type ItemF = { id: string; name: string; qty: string; price: string; status: Status; touched: boolean };
type PayF = { id: string; amount: string; paid_on: string };
function OrderForm({ id, car }: { id?: string; car?: string }) {
  const { c, commit } = useApp(), { t, tk } = useI18n(), close = useClose(), old = c.orders.find((o) => o.id === id);
  const find = (name: string) => c.carList.find((x) => key(x.name) === key(name));
  const fill = (i: ItemF, name: string): ItemF => { const x = find(name); return { ...i, name, price: x && !i.price ? str(x.price) : i.price, status: x && !i.touched ? (x.hand - x.sold - x.pre > 0 ? "sold" : "prebooked") : i.status }; };
  const blank = (): ItemF => ({ id: uid(), name: "", qty: "1", price: "", status: "prebooked", touched: false }), pblank = (): PayF => ({ id: uid(), amount: "", paid_on: today() });
  const [f, setF] = useState({ customer: old?.customer ?? "", note: old?.note ?? "", ordered_on: old?.ordered_on ?? today() });
  const [items, setItems] = useState<ItemF[]>(() => old ? old.items.map((i) => ({ ...i, qty: str(i.qty), price: String(i.price), touched: true })) : [car ? fill(blank(), c.cars.get(car)?.name ?? "") : blank()]);
  const [pays, setPays] = useState<PayF[]>(() => old ? old.pays.map((p) => ({ ...p, amount: str(p.amount) })) : [pblank()]);
  const [more, setMore] = useState(!!id);
  const put = (i: number, g: (x: ItemF) => ItemF) => setItems(items.map((x, j) => (j === i ? g(x) : x)));
  const total = items.reduce((a, i) => a + (i.status === "cancelled" ? 0 : int(i.qty) * num(i.price)), 0), paid = pays.reduce((a, p) => a + num(p.amount), 0);
  const customers = useMemo(() => [...new Map(c.orders.map((o) => [key(o.customer), { name: o.customer }])).values()], [c]);
  const carOpts = c.carList.map((x) => ({ name: x.name, sub: t("carHint", { a: Math.max(0, x.hand), b: Math.max(0, x.free) }) }));
  const submit = async () => {
    const customer = f.customer.trim(); if (!customer) return t("e_customer");
    const used = items.filter((i) => i.name.trim() || num(i.price)); if (!used.length || used.some((i) => !i.name.trim() || !int(i.qty))) return t("e_items");
    if (used.some((i) => i.status !== "cancelled" && !i.price.trim())) return t("e_price");
    const oid = id ?? uid(), p: Patch = { cars: [], orders: [{ id: oid, customer, note: f.note.trim(), ordered_on: f.ordered_on || today() }], items: [], payments: [] }, fresh = new Map<string, string>();
    for (const i of used) {
      const was = old?.items.find((x) => x.id === i.id), name = i.name.trim(), k = key(name);
      let cid = was && key(was.name) === k ? was.car_id : (find(name)?.id ?? fresh.get(k) ?? null);
      if (!cid && !was) { cid = uid(); fresh.set(k, cid); p.cars!.push({ id: cid, name, brand: "", price: num(i.price) }); }
      p.items!.push({ id: i.id, order_id: oid, car_id: cid, name: find(name)?.name ?? name, qty: int(i.qty), price: num(i.price), status: i.status });
    }
    p.payments = pays.filter((x) => num(x.amount) > 0).map((x): Payment => ({ id: x.id, order_id: oid, amount: num(x.amount), paid_on: x.paid_on || today() }));
    p.del = { items: (old?.items ?? []).filter((x) => !p.items!.some((i) => i.id === x.id)).map((x) => x.id), payments: (old?.pays ?? []).filter((x) => !p.payments!.some((i) => i.id === x.id)).map((x) => x.id) };
    await commit(p, "saved"); close();
  };
  return <Sheet title={t(id ? "editOrder" : "newOrder")} onClose={close}><Form submit={submit} label={`${t("save")} · ${tk(total)}`} onDelete={id ? async () => { await commit({ del: { orders: [id] } }, "deleted"); close(); } : undefined}>
    <Pick label={t("customer")} v={f.customer} set={(customer) => setF({ ...f, customer })} list={customers} />
    {items.map((i, x) => <div className="box" key={i.id}><Pick label={t("car")} v={i.name} set={(name) => put(x, (o) => fill(o, name))} list={carOpts} />
      {i.name.trim() && <p className="sub">{(() => { const k = find(i.name); return k ? t("carHint", { a: Math.max(0, k.hand), b: Math.max(0, k.free) }) : id && old?.items.some((o) => o.id === i.id && key(o.name) === key(i.name)) ? "" : t("willAdd"); })()}</p>}
      <div className="two"><Inp label={t("pieces")} number v={i.qty} set={(qty) => put(x, (o) => ({ ...o, qty }))} /><Inp label={t("priceEach")} money v={i.price} set={(price) => put(x, (o) => ({ ...o, price }))} /></div>
      <Seg label={t("status")} v={i.status} set={(status) => put(x, (o) => ({ ...o, status, touched: true }))} opts={STATUSES.filter((s) => id || s !== "cancelled").map((s) => [s, t(statusKey[s])])} /><p className="sub">{t(("h_" + i.status) as Key)}</p>
      {items.length > 1 && <button type="button" className="btn text" onClick={() => setItems(items.filter((_, j) => j !== x))}>{t("remove")}</button>}</div>)}
    <button type="button" className="btn" onClick={() => setItems([...items, blank()])}>{t("addAnother")}</button>
    <h3>{t("moneyIn")}</h3>{pays.map((p, x) => <div className={more || x ? "two" : ""} key={p.id}><Inp label={t("amount")} money v={p.amount} set={(amount) => setPays(pays.map((o, j) => (j === x ? { ...o, amount } : o)))} />{(more || x > 0) && <Inp label={t("date")} type="date" v={p.paid_on} set={(paid_on) => setPays(pays.map((o, j) => (j === x ? { ...o, paid_on } : o)))} />}</div>)}
    <div className="acts"><button type="button" className="btn text" onClick={() => setPays([...pays, pblank()])}>{t("addPayment")}</button><b className={total > paid ? "owe" : ""}>{total >= paid ? t("due", { n: tk(total - paid) }) : t("refund", { n: tk(paid - total) })}</b></div>
    {!more && <button type="button" className="btn text" onClick={() => setMore(true)}>+ {t("more_order")}</button>}
    {more && <div className="two"><Inp label={t("orderDate")} type="date" v={f.ordered_on} set={(ordered_on) => setF({ ...f, ordered_on })} /><Inp label={t("note")} hint={t("optional")} v={f.note} set={(note) => setF({ ...f, note })} /></div>}
  </Form></Sheet>;
}

function Pay({ id }: { id: string }) {
  const { c, commit, open } = useApp(), { t, tk } = useI18n(), o = c.orders.find((x) => x.id === id), [amount, setA] = useState(""), [date, setD] = useState(today()), back = () => open({ k: "order", id });
  if (!o) return null;
  return <Sheet title={t("addPayment")} onClose={back}><Form submit={async () => { if (!num(amount)) return t("e_amount"); await commit({ payments: [{ id: uid(), order_id: id, amount: num(amount), paid_on: date || today() }] }, "saved"); back(); }}>
    <p className="sub">{o.customer} · {t("due", { n: tk(o.due) })}</p><Inp label={t("amount")} money v={amount} set={setA} /><button type="button" className="btn" onClick={() => setA(String(o.due))}>{t("fullAmount", { n: tk(o.due) })}</button><Inp label={t("date")} type="date" v={date} set={setD} /></Form></Sheet>;
}
const TYPES = ["shipping", "customs", "delivery", "packaging", "ads", "other"];
function CostForm({ id }: { id?: string }) {
  const { book, commit } = useApp(), { t } = useI18n(), close = useClose(), old = book.costs.find((x) => x.id === id), [f, setF] = useState({ what: old?.what ?? "", type: old?.type ?? "shipping", amount: str(old?.amount), spent_on: old?.spent_on ?? today() });
  return <Sheet title={t(id ? "editCost" : "newCost")} onClose={close}><Form onDelete={id ? async () => { await commit({ del: { costs: [id] } }, "deleted"); close(); } : undefined} submit={async () => { if (!num(f.amount)) return t("e_amount"); await commit({ costs: [{ id: id ?? uid(), what: f.what.trim(), type: f.type, amount: num(f.amount), spent_on: f.spent_on || today() }] }, "saved"); close(); }}>
    <Inp label={t("amount")} money v={f.amount} set={(amount) => setF({ ...f, amount })} /><Seg label={t("type")} v={f.type} set={(type) => setF({ ...f, type })} opts={TYPES.map((k) => [k, t(("c_" + k) as Key)])} />
    <Inp label={t("what")} hint={t("optional")} v={f.what} set={(what) => setF({ ...f, what })} /><Inp label={t("date")} type="date" v={f.spent_on} set={(spent_on) => setF({ ...f, spent_on })} /></Form></Sheet>;
}

const COLS: [Col, Key][] = [["", "skip"], ["name", "carName"], ["qty", "pieces"], ["cost", "buyEach"], ["price", "sellPrice"], ["customer", "customer"], ["status", "status"], ["paid", "paidSoFar"]];
function Paste() {
  const { book, commit } = useApp(), { t } = useI18n(), close = useClose(), [text, setText] = useState(""), [cols, setCols] = useState<Col[]>([]), [header, setH] = useState(true), [paidUp, setP] = useState(true);
  const rows = useMemo(() => parseTable(text), [text]), body = header ? rows.slice(1) : rows, r = readRows(body, cols), named = cols.includes("name");
  const sum = (f: (x: (typeof r.rows)[number]) => boolean) => r.rows.filter(f).reduce((a, x) => a + x.qty, 0), orphan = sum((x) => x.orphan);
  const paste = (s: string) => { setText(s); const g = guessCols(parseTable(s)); setCols(g.cols); setH(g.header); };
  return <Sheet title={t("paste")} onClose={close}><Form label={t("addToBook")} submit={async () => { if (!rows.length) return t("e_paste"); if (!named) return t("pickName"); if (!r.rows.length) return t("e_paste"); await commit(importPatch(book, r.rows, paidUp, today(), uid), "imported"); close(); }}>
    <p className="sub">{t("pasteHelp")}</p><label className="field"><span>{t("yourRows")}</span><textarea rows={4} value={text} onChange={(e) => paste(e.target.value)} /></label>
    {rows.length > 0 && <><label className="check"><input type="checkbox" checked={header} onChange={(e) => setH(e.target.checked)} />{t("hasHeader")}</label>
      <div className="two">{cols.map((c, i) => <label className="field" key={i}><span>{(header && rows[0][i]) || t("column", { n: i + 1 })}</span><select value={c} onChange={(e) => setCols(cols.map((x, j) => (j === i ? (e.target.value as Col) : x)))}>{COLS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select><small>{body[0]?.[i]}</small></label>)}</div>
      {cols.includes("status") && <label className="check"><input type="checkbox" checked={paidUp} onChange={(e) => setP(e.target.checked)} />{t("deliveredPaid")}</label>}
      {named ? <div className="box"><b>{t("found", { a: sum(() => true), b: new Set(r.rows.map((x) => key(x.name))).size, c: new Set(r.rows.filter((x) => x.customer).map((x) => key(x.customer))).size })}</b>{r.skipped > 0 && <small>{t("skipped", { n: r.skipped })}</small>}{orphan > 0 && <small className="owe">{t("orphan", { n: orphan })}</small>}</div> : <p className="err">{t("pickName")}</p>}</>}
  </Form></Sheet>;
}

// A leading = + - @ would run as a formula when the file is opened in Sheets.
const csv = (rows: (string | number)[][]) => "\ufeff" + rows.map((r) => r.map((v) => (typeof v === "number" ? v : `"${(/^[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`)).join(",")).join("\r\n");
type Theme = "light" | "dark" | "auto";
function Look() {
  const { t } = useI18n(), root = document.documentElement, [v, setV] = useState((root.dataset.theme ?? "light") as Theme);
  const set = (x: Theme) => { setV(x); root.dataset.theme = x; try { localStorage.setItem("theme", x); } catch { /* private mode */ } };
  return <Seg label={t("look")} v={v} set={set} opts={[["light", t("light")], ["dark", t("dark")], ["auto", t("auto")]]} />;
}
function ShopName() {
  const { shop, reload } = useApp(), { t } = useI18n(), [v, setV] = useState(shop?.name ?? ""), [note, setNote] = useState("");
  if (!shop) return null;
  const save = async () => { try { await api.renameShop(shop.id, v.trim()); reload(); setNote(t("saved")); } catch { setNote(t("e_save")); } };
  return <div><div className="two"><Inp label={t("shopName")} v={v} set={(s) => { setV(s.slice(0, 60)); setNote(""); }} /><button className="btn" disabled={!v.trim() || v.trim() === shop.name} onClick={save}>{t("save")}</button></div>{note && <small role="status">{note}</small>}</div>;
}
function Account() {
  const { install, installed } = useInstall(), { c, book, shop } = useApp(), { t } = useI18n(), [people, setPeople] = useState<api.Member[]>([]), [link, setLink] = useState<{ url: string; who: string } | null>(null), [err, setErr] = useState(""), [copied, setCopied] = useState(false);
  useEffect(() => { api.getMembers().then(setPeople, () => setErr(t("offline"))); }, []);
  const give = async () => { setErr(""); setCopied(false); try { setLink({ url: await api.makeShopInvite(), who: t("otherShop") }); } catch { setErr(t("e_save")); } };
  const make = async (m?: api.Member) => { setErr(""); setCopied(false); try { setLink({ url: await api.makeInvite(m?.user_id ?? null), who: m?.name ?? t("partner") }); } catch { setErr(t("e_save")); } };
  const file = (name: string, rows: (string | number)[][]) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv(rows)], { type: "text/csv" })); a.download = `${name}-${today()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
  const files: [Key, () => void][] = [
    ["cars", () => file("cars", [["Car", "Brand", "Sell price", "In stock", "In shipment", "Upcoming", "Pre-booked", "To deliver", "Delivered", "Average cost"], ...c.carList.map((x) => [x.name, x.brand, x.price, Math.max(0, x.hand), x.shipping, x.upcoming, x.pre, x.sold, x.delivered, Math.round(x.avg * 100) / 100])])],
    ["orders", () => file("orders", [["Date", "Customer", "Car", "Pieces", "Price each", "Status", "Order total", "Order paid", "Note"], ...c.orders.flatMap((o) => o.items.map((i, k) => [o.ordered_on, o.customer, i.name, i.qty, i.price, i.status, k ? "" : o.total, k ? "" : o.paid, k ? "" : o.note]))])],
    ["costs", () => file("costs", [["Date", "What", "Type", "Amount"], ...book.costs.map((x) => [x.spent_on, x.what, x.type, x.amount])])],
  ];
  return <Sheet title={t("account")} onClose={useClose()}><div className="sbody">
    <ShopName /><h3>{t("partners")}</h3><div className="card flat">{people.map((m) => <div className="line" key={m.user_id}><b className="grow">{m.name}</b><button className="btn small" onClick={() => make(m)}>{t("resetFor")}</button></div>)}</div>
    <button className="btn main" onClick={() => make()}>{t("invite")}</button><p className="sub">{t("inviteHelp")}</p>
    {shop?.host && <><button className="btn" onClick={give}>{t("giveApp")}</button><p className="sub">{t("giveHelp")}</p></>}
    {link && <div className="box"><p>{t("linkReady", { n: link.who })}</p><input readOnly value={link.url} aria-label={t("copy")} onFocus={(e) => e.target.select()} /><button className="btn" onClick={() => navigator.clipboard.writeText(link.url).then(() => setCopied(true), () => {})}>{t(copied ? "copied" : "copy")}</button></div>}
    {err && <p className="err" role="alert">{err}</p>}
    <h3>{t("install")}</h3>{install ? <button className="btn" onClick={install}>{t("install")}</button> : <p className="sub">{t(installed ? "installed" : "installSteps")}</p>}
    <Look />
    <h3>{t("backup")}</h3><p className="sub">{t("backupHelp")}</p><div className="acts">{files.map(([k, f]) => <button className="btn" key={k} onClick={f}>{t(k)}</button>)}</div>
    <button className="btn text danger" onClick={() => api.signOut()}>{t("signOut")}</button>
  </div></Sheet>;
}
