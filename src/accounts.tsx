// Everything beyond buying and selling: owners, loans, suppliers, order problems, stock problems and the reports.
import { useState, type ReactNode } from "react";
import { today, useI18n, type Key } from "./lib/i18n";
import { alive, int, key, num, report, split, type Item, type Kind, type Move, type Patch, type Person } from "./lib/logic";
import { Form, Icon, Inp, Pick, Seg, Sheet, uid, uniq, useApp, type MoneyKind, type Problem } from "./ui";
import { Stats, type Go } from "./pages";

const move = (kind: Kind, o: Partial<Move>): Move => ({ id: uid(), kind, on_date: today(), amount: 0, extra: 0, qty: 0, person_id: null, car_id: null, order_id: null, party: "", reason: "", note: "", ...o });
const useClose = () => { const { open } = useApp(); return () => open(null); };
export function PersonSeg({ label, none, v, set }: { label: string; none?: string; v: string | null; set: (v: string | null) => void }) {
  const { book } = useApp();
  return <Seg label={label} v={v ?? ""} set={(x) => set(x || null)} opts={[...(none ? [["", none] as [string, string]] : []), ...book.people.map((p) => [p.id, p.name] as [string, string])]} />;
}

// ---------- partners, loans, suppliers, courier ----------
const GROUPS: [Key, MoneyKind[]][] = [["people", ["put_in", "take", "repay"]], ["w_courier", ["courier_in"]], ["supplier", ["sup_pay", "sup_back", "sup_lost"]], ["w_loan", ["loan_in", "loan_out"]]];
export function MoneyMenu() {
  const { open } = useApp(), { t } = useI18n();
  return <Sheet title={t("moneyMove")} onClose={useClose()}><div className="menu">{GROUPS.map(([g, ks]) => <div key={g}><h3>{t(g)}</h3>{ks.map((k) => <button key={k} onClick={() => open({ k: "moneyForm", kind: k })}><span className="grow">{t(("m_" + k) as Key)}<small>{t(("h_" + k) as Key)}</small></span><Icon n="next" s={18} /></button>)}</div>)}</div></Sheet>;
}
export function MoneyForm({ kind }: { kind: MoneyKind }) {
  const { c, book, commit, open } = useApp(), { t, tk } = useI18n(), close = useClose(), money = (x: number) => (x > 0 ? String(Math.round(x * 100) / 100) : "");
  const owner = ["put_in", "take", "repay"].includes(kind), loan = kind.startsWith("loan"), sup = kind.startsWith("sup");
  const [f, setF] = useState({ who: null as string | null, party: "", amount: kind === "courier_in" ? money(c.have.courier) : "", extra: "", date: today(), note: "" });
  const names = uniq(sup ? [...c.suppliers.map((s) => s.name), ...book.lots.map((l) => l.supplier ?? "")] : c.loans.map((l) => l.name)), p = split(c).people.find((x) => x.id === f.who), bal = (sup ? c.suppliers : c.loans).find((s) => key(s.name) === key(f.party))?.v ?? 0;
  if (owner && !book.people.length) return <Sheet title={t(("m_" + kind) as Key)} onClose={close}><div className="sbody"><p>{t("noPeople")}</p><button className="btn main" onClick={() => open({ k: "people" })}>{t("setPeople")}</button></div></Sheet>;
  const submit = async () => {
    if (owner && !f.who) return t("e_who"); if ((loan || sup) && !f.party.trim()) return t("e_party"); if (!num(f.amount)) return t("e_amount");
    await commit({ moves: [move(kind, { person_id: f.who, party: f.party.trim(), amount: num(f.amount), extra: num(f.extra), on_date: f.date || today(), note: f.note.trim() })] }, "saved"); close();
  };
  const hint = p && kind === "take" ? t(p.now >= 0 ? "getsNow" : "tookMore", { n: p.name }) + ": " + tk(Math.abs(p.now)) : p && kind === "repay" ? t("owedNow", { n: tk(p.owed) }) : bal ? `${t(loan ? "w_loan" : bal > 0 ? "w_supAdv" : "w_supDue")}: ${tk(Math.abs(bal))}` : "";
  return <Sheet title={t(("m_" + kind) as Key)} onClose={close}><Form submit={submit}>
    <p className="sub">{t(("h_" + kind) as Key)}</p>
    {owner && <PersonSeg label={t("who")} v={f.who} set={(who) => setF({ ...f, who })} />}{(loan || sup) && <Pick label={t(sup ? "supplier" : "lender")} v={f.party} set={(party) => setF({ ...f, party })} list={names} />}
    {hint && <p className="note">{hint}</p>}
    <Inp label={t("amount")} money v={f.amount} set={(amount) => setF({ ...f, amount })} />{(kind === "loan_out" || kind === "courier_in") && <Inp label={t(kind === "loan_out" ? "extraPaid" : "heldBack")} hint={t("optional")} money v={f.extra} set={(extra) => setF({ ...f, extra })} />}
    <div className="two"><Inp label={t("date")} type="date" v={f.date} set={(date) => setF({ ...f, date })} /><Inp label={t("note")} v={f.note} set={(note) => setF({ ...f, note })} /></div>
  </Form></Sheet>;
}
export function PeopleForm() {
  const { book, commit } = useApp(), { t, n } = useI18n(), close = useClose(), blank = () => ({ id: uid(), name: "", role: "partner" as Person["role"], share: "" });
  const [ps, setPs] = useState(() => (book.people.length ? book.people.map((p) => ({ ...p, share: p.share ? String(p.share) : "" })) : [blank(), blank()])), left = Math.round((100 - ps.reduce((a, p) => a + num(p.share), 0)) * 100) / 100;
  const put = (i: number, v: Partial<(typeof ps)[number]>) => setPs(ps.map((p, j) => (j === i ? { ...p, ...v } : p)));
  const submit = async () => {
    const keep = ps.filter((p) => p.name.trim()), gone = book.people.filter((p) => !keep.some((k) => k.id === p.id)).map((p) => p.id);
    if (!keep.length && !gone.length) return t("e_party"); if (left < 0) return t("e_share");
    if (gone.some((id) => [...book.moves, ...book.lots, ...book.costs].some((x) => x.person_id === id))) return t("e_person");
    await commit({ people: keep.map((p) => ({ id: p.id, name: p.name.trim().slice(0, 60), role: p.role, share: num(p.share) })), del: { people: gone } }, "saved"); close();
  };
  return <Sheet title={t("people")} onClose={close}><Form submit={submit}><p className="sub">{t("peopleHelp")}</p>
    {ps.map((p, i) => <div className="box" key={p.id}><div className="two"><Inp label={t("personName")} v={p.name} set={(name) => put(i, { name })} /><Inp label={t("share")} number v={p.share} set={(share) => put(i, { share })} /></div><Seg label={t("role")} v={p.role} set={(role) => put(i, { role })} opts={[["partner", t("rolePartner")], ["investor", t("investor")]]} /><button type="button" className="btn text" onClick={() => setPs(ps.filter((_, j) => j !== i))}>{t("remove")}</button></div>)}
    <button type="button" className="btn" onClick={() => setPs([...ps, blank()])}>{t("addPerson")}</button><p className={left < 0 ? "err" : "note"}>{left < 0 ? t("e_share") : t("staysIn", { n: n(left) })}</p>
  </Form></Sheet>;
}

// ---------- an order that went wrong ----------
export function ProblemMenu({ id }: { id: string }) {
  const { c, open } = useApp(), { t } = useI18n(), o = c.orders.find((x) => x.id === id); if (!o) return null;
  const live = o.items.filter((i) => alive(i.status)), has = live.length > 0, out = live.some((i) => i.status !== "prebooked");
  const list: [Problem, boolean][] = [["ret", out], ["swap", out], ["refused", out], ["cancel", has], ["wrong", out], ["lost", out], ["fake", out && o.pays.some((p) => p.via !== "courier")], ["allow", out], ["bad", o.due > 0 && out]];
  return <Sheet title={t("problem")} onClose={() => open({ k: "order", id })}><div className="menu">{list.filter((x) => x[1]).map(([p]) => <button key={p} onClick={() => open({ k: "problemForm", id, p })}><span className="grow">{t(("p_" + p) as Key)}<small>{t(("ph_" + p) as Key)}</small></span><Icon n="next" s={18} /></button>)}</div></Sheet>;
}
/** Marks q pieces of an item, splitting it when only some are affected. */
const mark = (i: Item, q: number, status: Item["status"]): Item[] => (q >= i.qty ? [{ ...i, status }] : [{ ...i, qty: i.qty - q }, { ...i, id: uid(), qty: q, status }]);
export function ProblemForm({ id, p }: { id: string; p: Problem }) {
  const { c, commit, open } = useApp(), { t, tk } = useI18n(), o = c.orders.find((x) => x.id === id), live = (o?.items ?? []).filter((i) => (p === "cancel" ? alive(i.status) : alive(i.status) && i.status !== "prebooked"));
  const [f, setF] = useState({ item: live[0]?.id ?? "", qty: "", refund: null as string | null, fee: o?.ship_fee && ["refused", "fake"].includes(p) ? String(o.ship_fee) : "", cond: "good" as "good" | "less" | "dead", worth: "", comp: "", swap: "", price: "", amount: p === "bad" ? String(o ? Math.max(0, o.due - o.preValue) : "") : "", date: today() });
  if (!o || !live.length) return null;
  const back = () => open({ k: "order", id }), one = p === "ret" || p === "swap", whole = p === "refused" || p === "cancel" || p === "lost", item = live.find((i) => i.id === f.item) ?? live[0], q = f.qty === "" ? item.qty : int(f.qty), car = c.cars.get(item.car_id ?? ""), next = c.carList.find((x) => key(x.name) === key(f.swap));
  // What the customer has paid beyond what is still being sold to them is what should go back.
  const less = one ? q * item.price : 0, wouldPay = Math.max(0, o.total - o.preValue - less - (whole ? o.total - o.preValue : 0)), refund = f.refund ?? String(Math.max(0, Math.min(o.paid, Math.round((o.paid - wouldPay - (p === "cancel" ? 0 : o.preValue)) * 100) / 100)) || ""), kept = whole && p !== "lost" ? Math.max(0, o.paid - num(refund)) : 0;
  const submit = async () => {
    const d = { order_id: id, on_date: f.date || today() }, patch: Patch = { items: [], moves: [], orders: [] }, m = patch.moves!, fee = num(f.fee), zeroFee = () => { if (o.ship_fee) patch.orders!.push({ id, customer: o.customer, note: o.note, ordered_on: o.ordered_on, ship_charge: o.ship_charge, ship_fee: 0, cod: o.cod }); };
    const lose = (reason: string, amount: number, extra: number) => live.filter((i) => i.car_id).forEach((i, k) => m.push(move("lose", { ...d, car_id: i.car_id, qty: i.qty, reason, amount: k ? 0 : amount, extra: k ? 0 : extra })));
    if (one && (!q || q > item.qty)) return t("e_many");
    if ((p === "ret" || whole) && num(refund) > Math.max(0, o.paid)) return `${t("received")}: ${tk(o.paid)}`;
    if (one) {
      patch.items = mark(item, q, "returned");
      if (car && f.cond === "dead") m.push(move("lose", { ...d, car_id: car.id, qty: q, reason: "damage" }));
      if (car && f.cond === "less") { if (!f.worth.trim() || num(f.worth) >= car.avg) return t("e_worth", { n: tk(car.avg) }); m.push(move("down", { ...d, car_id: car.id, qty: q, amount: car.avg - num(f.worth), reason: "damage" })); }
      if (fee) m.push(move("fee", { ...d, amount: fee, reason: p === "swap" ? "exchange" : "return" }));
    }
    if (p === "swap") { if (!next) return t("e_product"); if (!f.price.trim()) return t("e_price"); patch.items!.push({ id: uid(), order_id: id, car_id: next.id, name: next.name, qty: q, price: num(f.price), status: item.status }); }
    if (p === "refused" || p === "cancel") patch.items = live.map((i) => ({ ...i, status: p === "refused" ? "returned" : "cancelled" }));
    if (p === "refused") { zeroFee(); if (fee) m.push(move("fee", { ...d, amount: fee, reason: "refused" })); }
    if (p === "lost" || p === "fake") patch.items = live.map((i) => ({ ...i, status: "cancelled" }));
    if (p === "lost") lose("courier", num(f.comp), 0);
    if (p === "fake") { zeroFee(); lose("fake", 0, fee); patch.del = { payments: o.pays.filter((x) => x.via !== "courier").map((x) => x.id) }; }
    if (p === "ret" || whole) { if (num(refund)) m.push(move("refund", { ...d, amount: num(refund) })); if (kept) m.push(move("kept", { ...d, amount: kept })); }
    if (p === "wrong") { if (!fee) return t("e_amount"); m.push(move("fee", { ...d, amount: fee, reason: "wrong" })); }
    if (p === "allow") { const a = num(f.amount); if (!a) return t("e_amount"); if (a > o.total) return t("total") + ": " + tk(o.total); m.push(move("allow", { ...d, amount: a })); const cash = Math.max(0, a - o.due); if (cash) m.push(move("refund", { ...d, amount: cash })); }
    if (p === "bad") { const a = num(f.amount); if (!a) return t("e_amount"); if (a > o.due) return t("due", { n: tk(o.due) }); m.push(move("bad", { ...d, amount: a })); }
    await commit(patch, "saved"); back();
  };
  return <Sheet title={t(("p_" + p) as Key)} onClose={back}><Form submit={submit}><p className="sub">{o.customer} · {t(("ph_" + p) as Key)}</p>
    {one && <>{live.length > 1 && <Seg label={t("which")} v={item.id} set={(x) => setF({ ...f, item: x, qty: "" })} opts={live.map((i) => [i.id, i.name])} />}{item.qty > 1 && <Inp label={t("pieces")} number v={f.qty === "" ? String(item.qty) : f.qty} set={(qty) => setF({ ...f, qty: qty || "0" })} />}</>}
    {p === "swap" && <><Pick label={t("newOne")} v={f.swap} set={(swap) => { const x = c.carList.find((y) => key(y.name) === key(swap)); setF({ ...f, swap, price: x ? String(x.grp && x.grp === car?.grp ? item.price : x.price || "") : f.price }); }} list={c.carList.filter((x) => x.id !== item.car_id).sort((a, z) => +(z.grp !== "" && z.grp === car?.grp) - +(a.grp !== "" && a.grp === car?.grp)).map((x) => ({ name: x.name, sub: t("carHint", { a: Math.max(0, x.hand), b: Math.max(0, x.free) }) }))} /><Inp label={t("priceEach")} money v={f.price} set={(price) => setF({ ...f, price })} /></>}
    {one && car && <Seg label={t("cond")} v={f.cond} set={(cond) => setF({ ...f, cond })} opts={[["good", t("cGood")], ["less", t("cLess")], ["dead", t("cDead")]]} />}{one && f.cond === "less" && <Inp label={t("worthNow")} money v={f.worth} set={(worth) => setF({ ...f, worth })} />}
    {(p === "ret" || whole) && o.paid > 0 && <Inp label={t("refundNow")} money v={refund} set={(x) => setF({ ...f, refund: x })} />}{kept > 0 && <p className="note">{t("keptRest", { n: tk(kept) })}</p>}
    {p === "lost" && <Inp label={t("comp")} money v={f.comp} set={(comp) => setF({ ...f, comp })} />}{(one || p === "wrong" || p === "refused" || p === "fake") && <Inp label={t(p === "refused" ? "courierLoss" : p === "fake" ? "shipFee" : "courierExtra")} money v={f.fee} set={(fee) => setF({ ...f, fee })} />}
    {(p === "allow" || p === "bad") && <Inp label={t(p === "bad" ? "badAmt" : "allowAmt")} money v={f.amount} set={(amount) => setF({ ...f, amount })} />}
    <Inp label={t("date")} type="date" v={f.date} set={(date) => setF({ ...f, date })} /></Form></Sheet>;
}

// ---------- stock that is not what the book says ----------
type Fix = "missing" | "damage" | "down" | "short" | "gift" | "own";
export function StockFix({ id }: { id?: string }) {
  const { c, book, commit, open } = useApp(), { t, tk } = useI18n(), back = () => open(id ? { k: "car", id } : null), [name, setName] = useState(id ? (c.cars.get(id)?.name ?? "") : ""), car = c.carList.find((x) => key(x.name) === key(name));
  const [f, setF] = useState({ k: "missing" as Fix, n: "", got: "", worth: "", why: "slow" as "slow" | "damage" | "customs", who: null as string | null, date: today() }), hand = car ? Math.max(0, car.hand) : 0;
  const submit = async () => {
    if (!car) return t("e_product"); const q = int(f.n), d = { car_id: car.id, on_date: f.date || today() };
    if (f.k === "missing") { if (!f.n.trim()) return t("e_pieces"); if (q === car.hand) return t("e_same"); await commit({ moves: [move("lose", { ...d, qty: car.hand - q, reason: "missing" })] }, "saved"); return back(); }
    if (!q) return t("e_howmany"); if (q > hand) return t("e_stock"); if (f.k === "own" && !f.who) return t(book.people.length ? "e_who" : "noPeople");
    if (f.k === "down" && (!f.worth.trim() || num(f.worth) >= car.avg)) return t("e_worth", { n: tk(car.avg) });
    await commit({ moves: [f.k === "down" ? move("down", { ...d, qty: q, amount: Math.round((car.avg - num(f.worth)) * 100) / 100, reason: f.why }) : f.k === "own" ? move("take_goods", { ...d, qty: q, person_id: f.who }) : move("lose", { ...d, qty: q, amount: f.k === "short" ? num(f.got) : 0, reason: f.k })] }, "saved"); back();
  };
  return <Sheet title={t("stockFix")} onClose={back}><Form submit={submit}>
    {id ? <b>{name}</b> : <Pick label={t("car")} v={name} set={setName} list={c.carList.map((x) => ({ name: x.name, sub: t("bookSays", { n: Math.max(0, x.hand) }) }))} />}
    <Seg label={t("events")} v={f.k} set={(k) => setF({ ...f, k })} opts={(["missing", "damage", "down", "short", "gift", "own"] as Fix[]).map((k) => [k, t(("s_" + k) as Key)])} /><p className="sub">{t(("sh_" + f.k) as Key)}{car ? " " + t("bookSays", { n: hand }) : ""}</p>
    <Inp label={t(f.k === "missing" ? "counted" : "pieces")} number v={f.n} set={(n) => setF({ ...f, n })} />
    {f.k === "short" && <Inp label={t("gotBack")} money v={f.got} set={(got) => setF({ ...f, got })} />}{f.k === "down" && <><Inp label={t("worthNow")} money v={f.worth} set={(worth) => setF({ ...f, worth })} /><Seg label={t("whyLess")} v={f.why} set={(why) => setF({ ...f, why })} opts={[["slow", t("r_slow")], ["damage", t("r_damage")], ["customs", t("r_customs")]]} /></>}
    {f.k === "own" && (book.people.length ? <PersonSeg label={t("who")} v={f.who} set={(who) => setF({ ...f, who })} /> : <button type="button" className="btn" onClick={() => open({ k: "people" })}>{t("setPeople")}</button>)}
    <Inp label={t("date")} type="date" v={f.date} set={(date) => setF({ ...f, date })} /></Form></Sheet>;
}
const useMoveText = () => { const { book, c } = useApp(), { t, tk, n } = useI18n(); return (m: Move) => ({ who: [book.people.find((p) => p.id === m.person_id)?.name, c.cars.get(m.car_id ?? "")?.name, book.orders.find((o) => o.id === m.order_id)?.customer, m.party, m.note].filter(Boolean).join(" · "), num: m.kind === "down" ? `${n(m.qty)} × ${tk(m.amount)}` : m.amount ? tk(m.amount) : m.qty ? n(Math.abs(m.qty)) : tk(m.extra), title: t(("m_" + m.kind) as Key) }); };
export function EntryView({ id }: { id: string }) {
  const { book, commit, open, notify } = useApp(), { t, day, tk } = useI18n(), text = useMoveText(), m = book.moves.find((x) => x.id === id); if (!m) return null;
  const x = text(m), back = () => open(m.order_id ? { k: "order", id: m.order_id } : null);
  return <Sheet title={x.title} onClose={back}><div className="sbody"><p className="sub">{[day(m.on_date), x.who].filter(Boolean).join(" · ")}</p><b>{x.num}</b>{m.extra > 0 && m.amount > 0 && <p>+ {tk(m.extra)}</p>}<button className="btn danger" onClick={async () => { try { await commit({ del: { moves: [id] } }, "deleted"); back(); } catch { notify("e_save"); } }}>{t("delete")}</button></div></Sheet>;
}

// ---------- reports ----------
type View = "sum" | "profit" | "leaks" | "deals" | "where" | "log";
const VIEWS: View[] = ["sum", "profit", "leaks", "deals", "where", "log"];
const Row = ({ label, v, small, strong, cls = "" }: { label: string; v: string; small?: string; strong?: boolean; cls?: string }) => <div className={"line" + (strong ? " strong" : "")}><span className="grow">{label}{small && <small>{small}</small>}</span><em className={cls}>{v}</em></div>;
export function Money({ go }: { go: Go }) {
  const { t, mon } = useI18n(), { c } = useApp(), [v, setV] = useState<View>("sum"), [m, setM] = useState(""), ms = [...new Set(c.entries.map((e) => e.m))].sort().reverse();
  const when: ReactNode = ms.length > 1 && <select className="pickm" aria-label={t("month")} value={m} onChange={(e) => setM(e.target.value)}><option value="">{t("allTime")}</option>{ms.map((x) => <option key={x} value={x}>{mon(x)}</option>)}</select>;
  return <><div className="chips views">{VIEWS.map((k) => <button key={k} aria-pressed={v === k} onClick={() => { setV(k); scrollTo(0, 0); }}>{t(("v_" + k) as Key)}</button>)}</div>
    {v === "sum" ? <Overview go={go} /> : v === "profit" ? <Profit m={m} when={when} /> : v === "leaks" ? <Leaks m={m} when={when} /> : v === "deals" ? <Deals m={m} when={when} /> : v === "where" ? <Where /> : <Log />}</>;
}
function Overview({ go }: { go: Go }) {
  const { c, book, open } = useApp(), { t, tk, day, mon } = useI18n(), x = c.t, costs = [...book.costs].sort((a, b) => b.spent_on.localeCompare(a.spent_on));
  return <>
    <Stats s={[[t("received"), tk(x.received)], [t("spent"), tk(x.spent)], [t("toCollect"), tk(x.due)], [t("realProfit"), tk(x.profit)]]} />
    <button className="btn wide" onClick={() => open({ k: "money" })}>{t("moneyMove")}</button>
    <section><h2>{t("whoOwes")}</h2><div className="card">{!c.owes.length && <p className="quiet"><Icon n="check" s={20} />{t("nobodyOwes")}</p>}{c.owes.map((o) => <button className="line" key={o.name} onClick={() => go("orders", "due", o.name)}><b className="grow">{o.name}</b><em className="owe">{tk(o.due)}</em><Icon n="next" s={18} /></button>)}</div></section>
    <section><div className="shd"><h2>{t("otherCosts")}</h2><button className="btn small" onClick={() => open({ k: "cost" })}>{t("newCost")}</button></div><div className="card">{!costs.length && <p className="quiet">{t("noCosts")}</p>}{costs.map((k) => <button className="line" key={k.id} onClick={() => open({ k: "cost", id: k.id })}><span className="grow"><b>{k.what || t(("c_" + k.type) as Key)}</b><small>{t(("c_" + k.type) as Key)} · {day(k.spent_on)}</small></span><em>{tk(k.amount)}</em></button>)}</div></section>
    {c.months.length > 0 && <section><h2>{t("months")}</h2><div className="card scroll"><table><thead><tr><th>{t("month")}</th><th>{t("received")}</th><th>{t("spent")}</th><th>{t("diff")}</th></tr></thead><tbody>{c.months.map(([m, v]) => <tr key={m}><td>{mon(m)}</td><td>{tk(v.in)}</td><td>{tk(v.out)}</td><td><b>{tk(v.in - v.out)}</b></td></tr>)}</tbody></table></div></section>}
  </>;
}
function Profit({ m, when }: { m: string; when: ReactNode }) {
  const { c, book, open } = useApp(), { t, tk, n } = useI18n(), r = report(c, m), s = split(c), P = c.t.profit, both = r.lines.clothing.direct !== 0 && r.lines.diecast.direct !== 0;
  return <><section><div className="shd"><h2>{t("realProfit")}</h2>{when}</div><div className="card">
    {!r.acc.size && <p className="quiet">{t("noSales")}</p>}{[...r.acc].filter(([, v]) => Math.abs(v) >= 0.5).sort((a, z) => z[1] - a[1]).map(([k, v]) => <Row key={k} label={t((k.startsWith("c_") ? k : "a_" + k) as Key)} v={tk(v)} />)}
    {r.acc.size > 0 && <Row strong label={t("realProfit")} small={t("realHelp")} v={tk(r.profit)} cls={r.profit < 0 ? "neg" : "pos"} />}</div>{c.t.noCost > 0 && <p className="err">{t("noCost", { n: c.t.noCost })}</p>}</section>
    {both && <section><h2>{t("diecast")} / {t("clothing")}</h2><div className="card scroll"><table><thead><tr><th /><th>{t("diecast")}</th><th>{t("clothing")}</th></tr></thead><tbody>{([["a_sales", (l) => l.sales], ["direct", (l) => l.direct], ["sharedCosts", (l) => l.shared], ["realProfit", (l) => l.direct + l.shared]] as [Key, (l: typeof r.lines.diecast) => number][]).map(([k, g]) => <tr key={k}><td>{t(k)}</td><td>{tk(g(r.lines.diecast))}</td><td>{tk(g(r.lines.clothing))}</td></tr>)}</tbody></table></div></section>}
    {!m && <section><div className="shd"><h2>{t("v_profit")}</h2><button className="btn small" onClick={() => open({ k: "people" })}>{t("setPeople")}</button></div>
      {!book.people.length ? <div className="card"><p className="quiet">{t("noPeople")}</p></div> : <div className="people">{s.people.map((p) => <div className="card person" key={p.id}><small>{t(p.now >= 0 ? "getsNow" : P < 0 && p.took < 0.5 ? "lossOff" : "tookMore", { n: p.name })}</small><strong className={p.now < 0 ? "neg" : ""}>{tk(Math.abs(p.now))}</strong><Row label={t("putIn")} v={tk(p.put)} /><Row label={P < 0 ? t("partLoss") : `${t("partOf")} (${n(p.share)}%)`} v={tk(p.part)} />{p.took > 0 && <Row label={t("taken")} v={tk(-p.took)} />}{p.owed > 0 && <Row label={t("owedBack")} v={tk(p.owed)} />}</div>)}
        <p className="note">{P > 0 && !book.people.some((p) => p.share) ? t("noShare") : `${t("stays")}: ${tk(s.kept)}`}<br />{t("cashNote")} {t("w_cash")}: {tk(c.have.cash)}</p></div>}</section>}</>;
}
function Leaks({ m, when }: { m: string; when: ReactNode }) {
  const { c } = useApp(), { t, tk } = useI18n(), l = report(c, m).leaks;
  return <section><div className="shd"><h2>{t("v_leaks")}</h2>{when}</div><p className="sub">{t("leaksHelp")}</p><div className="card">{!l.length && <p className="quiet"><Icon n="check" s={20} />{t("noLeaks")}</p>}{l.map(({ k, v }) => <Row key={k} label={t(("a_" + k) as Key)} small={t(("f_" + k) as Key)} v={tk(v)} cls="neg" />)}{l.length > 1 && <Row strong label={t("w_total")} v={tk(l.reduce((a, x) => a + x.v, 0))} />}</div></section>;
}
function Deals({ m, when }: { m: string; when: ReactNode }) {
  const { c } = useApp(), { t, tk } = useI18n(), ps = report(c, m).products;
  return <section><div className="shd"><h2>{t("v_deals")}</h2>{when}</div><p className="sub">{t("dealsHelp")}</p><div className="card">{!ps.length && <p className="quiet">{t("noSales")}</p>}{ps.map((p) => <Row key={p.line + p.name} label={p.name} small={p.line ? t("soldFor", { n: tk(p.sales) }) : t("a_L_supplier")} v={tk(p.v)} cls={p.v < 0 ? "neg" : "pos"} />)}</div></section>;
}
function Where() {
  const { c, open } = useApp(), { t, tk } = useI18n(), h = c.have, o = c.owe, show = (v: number) => Math.abs(v) >= 0.5;
  const have = ([["w_cash", h.cash], ["w_courier", h.courier], ["w_custDue", h.custDue], ["stockValue", h.stock], ["w_supAdv", h.supAdv], ["w_equip", h.equip]] as [Key, number][]).filter((x) => show(x[1]) || x[0] === "w_cash"), whose = ([["w_supDue", o.supDue], ["w_loan", o.loan], ["w_custAdv", o.custAdv], ["w_people", o.people]] as [Key, number][]).filter((x) => show(x[1]));
  return <><section><h2>{t("w_have")}</h2><div className="card">{have.map(([k, v]) => <Row key={k} label={t(k)} v={tk(v)} cls={v < 0 ? "neg" : ""} />)}<Row strong label={t("w_total")} v={tk(Object.values(h).reduce((a, x) => a + x, 0))} /></div><p className="note">{t("w_check")}</p></section>
    <section><h2>{t("w_whose")}</h2><div className="card">{whose.map(([k, v]) => <Row key={k} label={t(k)} v={tk(v)} />)}{c.people.filter((p) => show(p.put - p.took)).map((p) => <Row key={p.id} label={t("w_owner", { n: p.name })} small={p.took ? `${t("taken")}: ${tk(p.took)}` : ""} v={tk(p.put - p.took)} />)}<Row label={t("w_profit")} v={tk(c.t.profit)} cls={c.t.profit < 0 ? "neg" : ""} /><Row strong label={t("w_total")} v={tk(Object.values(o).reduce((a, x) => a + x, 0) + c.people.reduce((a, p) => a + p.put - p.took, 0) + c.t.profit)} /></div></section>
    {c.suppliers.length + c.loans.length > 0 && <section><h2>{t("supplier")} / {t("w_loan")}</h2><div className="card">{c.suppliers.map((s) => <Row key={"s" + s.name} label={s.name || t("supplier")} small={t(s.v > 0 ? "w_supAdv" : "w_supDue")} v={tk(Math.abs(s.v))} />)}{c.loans.map((s) => <Row key={"l" + s.name} label={s.name} small={t("w_loan")} v={tk(s.v)} />)}</div></section>}
    <button className="btn wide" onClick={() => open({ k: "money" })}>{t("moneyMove")}</button></>;
}
function Log() {
  const { book, open } = useApp(), { t, day } = useI18n(), text = useMoveText(), [max, setMax] = useState(100), ms = [...book.moves].sort((a, z) => z.on_date.localeCompare(a.on_date));
  return <section><h2>{t("v_log")}</h2><div className="card">{!ms.length && <p className="quiet">{t("noLog")}</p>}{ms.slice(0, max).map((m) => { const x = text(m); return <button className="line" key={m.id} onClick={() => open({ k: "entry", id: m.id })}><span className="grow"><b>{x.title}</b><small>{[day(m.on_date), x.who].filter(Boolean).join(" · ")}</small></span><em>{x.num}</em></button>; })}</div>{ms.length > max && <button className="btn wide" onClick={() => setMax(max + 200)}>{t("more")}</button>}</section>;
}
