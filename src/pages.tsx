import { useState, type ReactNode } from "react";
import { useI18n, type Key } from "./lib/i18n";
import { type CarX, type OrderX } from "./lib/logic";
import { Icon, InApp, Pill, useApp, useInstall } from "./ui";

export type CarFilter = "all" | "stock" | "shipping" | "upcoming" | "short" | "out";
export type OrderFilter = "all" | "sold" | "prebooked" | "due" | "delivered";
export type Go = (tab: "cars" | "orders" | "money", filter?: string, q?: string) => void;
const isShort = (c: CarX) => c.free < 0 || c.hand < 0;
const Empty = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => <div className="empty"><h2>{title}</h2><p>{text}</p>{children}</div>;
const StartButtons = () => { const { open } = useApp(), { t } = useI18n(); return <div className="starts"><button className="btn main" onClick={() => open({ k: "carForm" })}>{t("newCar")}</button><button className="btn" onClick={() => open({ k: "paste" })}><Icon n="sheet" s={20} />{t("paste")}</button></div>; };

export function deliverPatch(o: OrderX) { return { items: o.items.filter((i) => i.status === "sold").map((i) => ({ ...i, status: "delivered" as const })) }; }
export function useDeliver() {
  const { commit, notify } = useApp(), [busy, setBusy] = useState("");
  return { busy, deliver: async (o: OrderX) => { setBusy(o.id); try { await commit(deliverPatch(o), "delivered"); } catch { notify("e_save"); } setBusy(""); } };
}

/** Stays on Home until the shop has its first car and first order. */
function FirstSteps() {
  const { c, book, open } = useApp(), { t, n } = useI18n(), hasCar = book.lots.length > 0;
  const steps: [Key, Key, boolean, () => void][] = [["step1", "step1h", hasCar, () => open({ k: "carForm" })], ["step2", "step2h", c.orders.length > 0, () => open({ k: "orderForm" })], ["step3", "step3h", book.costs.length > 0, () => open({ k: "cost" })]];
  if (hasCar && c.orders.length) return null;
  const next = steps.findIndex((s) => !s[2]);
  return <section className="first"><h2>{t("firstSteps")}</h2><div className="card">{steps.map(([k, h, done, f], i) => <button key={k} className={"line" + (done ? " done" : i === next ? " next" : "")} onClick={f}><i className="stepno">{done ? <Icon n="check" s={18} /> : n(i + 1)}</i><span className="grow"><b>{t(k)}</b><small>{t(h)}</small></span><Icon n="next" s={18} /></button>)}</div>
    {!c.carList.length && <button className="btn wide sheet" onClick={() => open({ k: "paste" })}><Icon n="sheet" s={20} />{t("paste")}</button>}</section>;
}
export function Home({ go }: { go: Go }) {
  const { c, open } = useApp(), { t, tk, n } = useI18n(), { busy, deliver } = useDeliver(), { install } = useInstall(), x = c.t;
  const todo = c.orders.filter((o) => o.items.some((i) => i.status === "sold")).reverse(), short = c.carList.filter(isShort);
  const steps: [Key, number, () => void][] = [["upcoming", x.upcoming, () => go("cars", "upcoming")], ["shipping", x.shipping, () => go("cars", "shipping")], ["inStock", x.stock, () => go("cars", "stock")], ["delivered", x.delivered, () => go("orders", "delivered")]];
  return <>
    <button className="hero" onClick={() => go("money")}>
      <span>{t("toCollect")}</span><strong>{tk(x.due)}</strong>
      <div><p><span>{t("received")}</span><b>{tk(x.received)}</b></p><p><span>{t("spent")}</span><b>{tk(x.spent)}</b></p></div>
    </button>
    <InApp />
    {install && <div className="install"><span className="grow"><b>{t("install")}</b><small>{t("installHelp")}</small></span><button className="btn small" onClick={install}>{t("install")}</button></div>}
    <FirstSteps />
    {(c.carList.length > 0 || c.orders.length > 0) && <>
      <section><h2>{t("whereCars")}</h2><div className="road">{steps.map(([k, v, f]) => <button key={k} className={v ? "has" : ""} onClick={f}><b>{n(v)}</b><i /><span>{t(k)}</span></button>)}</div></section>
      {short.length > 0 && <section><h2>{t("needsYou")}</h2><div className="card">{short.slice(0, 4).map((s) => <button className="line" key={s.id} onClick={() => open({ k: "car", id: s.id })}><span className="grow"><b>{s.name}</b></span><em className="badnum">−{n(Math.max(-s.free, -s.hand))}</em></button>)}{short.length > 4 && <button className="line all" onClick={() => go("cars", "short")}>{t("seeAll", { n: short.length })}</button>}</div></section>}
      <section><h2>{t("toDeliver")}</h2><div className="card">{!todo.length && <p className="quiet"><Icon n="check" s={20} />{t("allDone")}</p>}
        {todo.slice(0, 5).map((o) => <div className="line" key={o.id}><button className="grow plain" onClick={() => open({ k: "order", id: o.id })}><b>{o.customer}</b><small>{o.items.filter((i) => i.status === "sold").map((i) => `${n(i.qty)}× ${i.name}`).join(", ")}</small>{o.due > 0 && <small className="owe">{t("due", { n: tk(o.due) })}</small>}</button><button className="btn small" disabled={busy === o.id} onClick={() => deliver(o)}>{t("markDelivered")}</button></div>)}
        {todo.length > 5 && <button className="line all" onClick={() => go("orders", "sold")}>{t("seeAll", { n: todo.length })}</button>}</div></section>
    </>}
  </>;
}

function Tools<F extends string>({ q, setQ, ph, f, setF, opts }: { q: string; setQ: (s: string) => void; ph: string; f: F; setF: (f: F) => void; opts: [F, string, number][] }) {
  const { n } = useI18n();
  return <div className="tools"><label className="search"><Icon n="search" s={20} /><input type="search" value={q} placeholder={ph} aria-label={ph} onChange={(e) => setQ(e.target.value)} /></label>
    <div className="chips">{opts.filter(([k, , c]) => c || k === "all" || k === f).map(([k, l, c]) => <button key={k} aria-pressed={k === f} onClick={() => setF(k)}>{l} <span>{n(c)}</span></button>)}</div></div>;
}
const Stats = ({ s }: { s: [string, string][] }) => <dl className="stats">{s.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

export function Cars({ f, setF, q, setQ }: { f: CarFilter; setF: (f: CarFilter) => void; q: string; setQ: (s: string) => void }) {
  const { c, open } = useApp(), { t, tk, n } = useI18n(), [max, setMax] = useState(100);
  const tests: Record<CarFilter, (c: CarX) => boolean> = { all: () => true, stock: (x) => x.hand > 0, shipping: (x) => x.shipping > 0, upcoming: (x) => x.upcoming > 0, short: isShort, out: (x) => x.lots.length > 0 && x.free === 0 };
  const names: Record<CarFilter, Key> = { all: "all", stock: "inStock", shipping: "shipping", upcoming: "upcoming", short: "short", out: "soldOut" };
  const list = c.carList.filter((x) => tests[f](x) && `${x.name} ${x.brand}`.toLowerCase().includes(q.trim().toLowerCase()));
  if (!c.carList.length) return <Empty title={t("noCars")} text={t("welcomeText")}><StartButtons /></Empty>;
  return <>
    <Stats s={[[t("inStock"), n(c.t.stock)], [t("sold"), n(c.t.sold)], [t("bought"), n(c.t.bought)], [t("totalSales"), tk(c.t.sales)]]} />
    <Tools q={q} setQ={setQ} ph={t("findCar")} f={f} setF={setF} opts={(Object.keys(tests) as CarFilter[]).map((k) => [k, t(names[k]), c.carList.filter(tests[k]).length])} />
    <div className="card">{!list.length && <p className="quiet">{t("noMatch")}</p>}{list.slice(0, max).map((x) => {
      const bits = [x.shipping && t("nShip", { n: x.shipping }), x.upcoming && t("nUp", { n: x.upcoming }), x.pre && t("nPre", { n: x.pre }), x.sold && t("nTodo", { n: x.sold })].filter(Boolean);
      return <button className="line car" key={x.id} onClick={() => open({ k: "car", id: x.id })}>
        <span className={"count" + (x.hand > 0 ? " on" : "")}><b>{n(Math.max(0, x.hand))}</b><i>{t("stockWord")}</i></span>
        <span className="grow"><b>{x.name}</b>{bits.length > 0 && <small>{bits.join(" · ")}</small>}{isShort(x) ? <small className="owe">{x.free < 0 ? t("short") + " " + n(-x.free) : t("notArrived", { n: -x.hand })}</small> : <small>{x.free > 0 ? t("left", { n: x.free }) : t("noneLeft")}</small>}</span>
        <em>{x.price ? tk(x.price) : "–"}</em></button>; })}</div>
    {list.length > max && <button className="btn wide" onClick={() => setMax(max + 200)}>{t("more")}</button>}
  </>;
}

export function Orders({ f, setF, q, setQ }: { f: OrderFilter; setF: (f: OrderFilter) => void; q: string; setQ: (s: string) => void }) {
  const { c, open } = useApp(), { t, tk, n, day } = useI18n(), [max, setMax] = useState(80);
  const has = (s: string) => (o: OrderX) => o.items.some((i) => i.status === s);
  const tests: Record<OrderFilter, (o: OrderX) => boolean> = { all: () => true, sold: has("sold"), prebooked: has("prebooked"), due: (o) => o.due > 0, delivered: has("delivered") };
  const names: Record<OrderFilter, Key> = { all: "all", sold: "toDeliver", prebooked: "prebooked", due: "owesMoney", delivered: "delivered" };
  const list = c.orders.filter((o) => tests[f](o) && [o.customer, o.note, ...o.items.map((i) => i.name)].join(" ").toLowerCase().includes(q.trim().toLowerCase()));
  if (!c.orders.length) return <Empty title={t("noOrders")} text={t("noOrdersText")}><div className="starts"><button className="btn main" onClick={() => open({ k: "orderForm" })}>{t("newOrder")}</button></div></Empty>;
  return <>
    <Tools q={q} setQ={setQ} ph={t("findOrder")} f={f} setF={setF} opts={(Object.keys(tests) as OrderFilter[]).map((k) => [k, t(names[k]), c.orders.filter(tests[k]).length])} />
    {!list.length && <p className="quiet">{t("noMatch")}</p>}
    <div className="orders">{list.slice(0, max).map((o) => <button className="card order" key={o.id} onClick={() => open({ k: "order", id: o.id })}>
      <span className="otop"><span className="grow"><b>{o.customer}</b><small>{day(o.ordered_on)}</small></span><span className="amt"><b>{tk(o.total)}</b><small className={o.due ? "owe" : "ok"}>{o.due ? t("due", { n: tk(o.due) }) : o.over ? t("refund", { n: tk(o.over) }) : o.total ? t("paidFull") : ""}</small></span></span>
      {o.items.map((i) => <span className="oitem" key={i.id}><span className="grow">{n(i.qty)}× {i.name}</span><Pill s={i.status} /></span>)}
    </button>)}</div>
    {list.length > max && <button className="btn wide" onClick={() => setMax(max + 200)}>{t("more")}</button>}
  </>;
}

export function Money({ go }: { go: Go }) {
  const { c, book, open } = useApp(), { t, tk, day, mon } = useI18n(), x = c.t, costs = [...book.costs].sort((a, b) => b.spent_on.localeCompare(a.spent_on));
  const L = ({ k, v, help, warn }: { k: Key; v: number; help?: string; warn?: string }) => <div className="line"><span className="grow">{t(k)}{help && <small>{help}</small>}{warn && <small className="owe">{warn}</small>}</span><em>{tk(v)}</em></div>;
  return <>
    <Stats s={[[t("received"), tk(x.received)], [t("spent"), tk(x.spent)], [t("toCollect"), tk(x.due)], [t("balance"), tk(x.received - x.spent)]]} />
    <section><h2>{t("whoOwes")}</h2><div className="card">{!c.owes.length && <p className="quiet"><Icon n="check" s={20} />{t("nobodyOwes")}</p>}{c.owes.map((o) => <button className="line" key={o.name} onClick={() => go("orders", "due", o.name)}><b className="grow">{o.name}</b><em className="owe">{tk(o.due)}</em><Icon n="next" s={18} /></button>)}</div></section>
    <section><h2>{t("addsUp")}</h2><div className="card"><L k="profit" v={x.sales - x.cogs} help={t("profitHelp")} warn={x.noCost ? t("noCost", { n: x.noCost }) : ""} /><L k="spentCars" v={x.carSpend} help={t("spentCarsHelp")} /><L k="otherCosts" v={x.other} /><L k="dueSales" v={x.due - x.duePre} /><L k="duePre" v={x.duePre} /></div></section>
    <section><div className="shd"><h2>{t("otherCosts")}</h2><button className="btn small" onClick={() => open({ k: "cost" })}>{t("newCost")}</button></div><div className="card">{!costs.length && <p className="quiet">{t("noCosts")}</p>}{costs.map((k) => <button className="line" key={k.id} onClick={() => open({ k: "cost", id: k.id })}><span className="grow"><b>{k.what || t(("c_" + k.type) as Key)}</b><small>{t(("c_" + k.type) as Key)} · {day(k.spent_on)}</small></span><em>{tk(k.amount)}</em></button>)}</div></section>
    {c.months.length > 0 && <section><h2>{t("months")}</h2><div className="card scroll"><table><thead><tr><th>{t("month")}</th><th>{t("received")}</th><th>{t("spent")}</th><th>{t("diff")}</th></tr></thead><tbody>{c.months.map(([m, v]) => <tr key={m}><td>{mon(m)}</td><td>{tk(v.in)}</td><td>{tk(v.out)}</td><td><b>{tk(v.in - v.out)}</b></td></tr>)}</tbody></table></div></section>}
  </>;
}
