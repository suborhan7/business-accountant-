import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Shop } from "#api";
import { key, type Calc, type Book, type Patch, type Status } from "./lib/logic";
import { useI18n, type Key } from "./lib/i18n";

const P: Record<string, string> = {
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z", cars: "M3 16v-3l2-1 2-4h7l3 4 4 1v3h-2M9 16h6M3 16h2M9 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0z", orders: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  count: "M9 4h6v3H9zM15 5h4v16H5V5h4M9 13l2 2 4-4", money: "M3 6h18v12H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6 9v.01M18 15v.01", add: "M12 5v14M5 12h14", user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6", close: "M6 6l12 12M18 6 6 18", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4", next: "M9 5l7 7-7 7", sheet: "M4 4h16v16H4zM4 10h16M4 15h16M10 4v16", check: "M5 12l5 5 9-11",
};
export const Icon = ({ n, s = 24 }: { n: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>;

export type SheetState =
  | { k: "add" } | { k: "account" } | { k: "paste" } | { k: "cost"; id?: string } | { k: "car"; id: string } | { k: "carForm"; id?: string } | { k: "move"; id: string }
  | { k: "order"; id: string } | { k: "orderForm"; id?: string; car?: string } | { k: "pay"; id: string }
  | { k: "clothes" } | { k: "money" } | { k: "moneyForm"; kind: MoneyKind } | { k: "people" } | { k: "stockFix"; id?: string } | { k: "problem"; id: string } | { k: "problemForm"; id: string; p: Problem } | { k: "entry"; id: string };
export type MoneyKind = "put_in" | "take" | "repay" | "loan_in" | "loan_out" | "sup_pay" | "sup_back" | "sup_lost" | "courier_in";
export type Problem = "ret" | "swap" | "refused" | "cancel" | "wrong" | "lost" | "fake" | "allow" | "bad";
export type AppApi = { shop: Shop | null; reload: () => void; book: Book; c: Calc; commit: (p: Patch, msg?: Key) => Promise<void>; open: (s: SheetState | null) => void; notify: (k: Key) => void; dirty: { current: boolean } };
export const AppCtx = createContext<AppApi>(null as never);
export const useApp = () => useContext(AppCtx);

export function Sheet({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), { t } = useI18n();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); d.focus(); return () => d.close(); }, []);
  return <dialog ref={ref} tabIndex={-1} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
    // Android can close a dialog on Back without asking. Reopen it so onClose decides.
    onClose={(e) => { if (e.target === ref.current && !ref.current.open) { ref.current.showModal(); onClose(); } }}>
    <div className="shead"><h2>{title}</h2><button type="button" className="icon" aria-label={t("close")} onClick={onClose}><Icon n="close" /></button></div>
    {children}
  </dialog>;
}
/** A form with one save button. submit returns an error to show, or nothing when it is done. */
export function Form({ children, submit, label, onDelete }: { children: ReactNode; submit: () => Promise<string | void>; label?: string; onDelete?: () => Promise<string | void> }) {
  const { t } = useI18n(), [err, setErr] = useState(""), [busy, setBusy] = useState(false), alive = useRef(true), dirty = useApp()?.dirty;
  useEffect(() => { alive.current = true; return () => { alive.current = false; if (dirty) dirty.current = false; }; }, [dirty]);
  const run = async (f: () => Promise<string | void>) => {
    setBusy(true); setErr("");
    let m: string | void;
    try { m = await f(); } catch { m = t("e_save"); }
    if (alive.current) { setBusy(false); setErr(m || ""); }
  };
  return <form noValidate onInput={() => { if (dirty) dirty.current = true; }} onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) run(submit); }}>
    <div className="sbody">{children}</div>
    <div className="sfoot">{err && <p className="err" role="alert">{err}</p>}<div className="row2">{onDelete && <button type="button" className="btn danger" disabled={busy} onClick={() => run(onDelete)}>{t("delete")}</button>}<button className="btn main" disabled={busy}>{busy ? t("saving") : (label ?? t("save"))}</button></div></div>
  </form>;
}
type InpProps = { label: string; v: string; set: (v: string) => void; hint?: string; type?: string; money?: boolean; number?: boolean; id?: string; auto?: string };
export const Inp = ({ label, v, set, hint, type = "text", money, number, auto }: InpProps) => <label className="field"><span>{label}{hint && <i>{hint}</i>}</span><div className={money ? "taka" : ""}><input type={type} value={v} onChange={(e) => set(e.target.value)} inputMode={money ? "decimal" : number ? "numeric" : undefined} autoComplete={auto ?? "off"} /></div></label>;
export function Seg<T extends string>({ label, v, set, opts }: { label: string; v: T; set: (v: T) => void; opts: [T, string][] }) {
  return <div className="field" role="radiogroup" aria-label={label}><span>{label}</span><div className="seg">{opts.map(([k, l]) => <button type="button" key={k} role="radio" aria-checked={k === v} onClick={() => set(k)}>{l}</button>)}</div></div>;
}
export function PwInp({ label, hint, v, set, auto }: InpProps) {
  const { t } = useI18n(), [on, setOn] = useState(false);
  return <div className="pw"><Inp label={label} hint={hint} v={v} set={set} auto={auto} type={on ? "text" : "password"} /><button type="button" className="btn text" onClick={() => setOn(!on)}>{t(on ? "hide" : "show")}</button></div>;
}
/** Shown inside Messenger's and Facebook's own browser, where a login is not kept and installing is impossible. */
export const InApp = () => { const { t } = useI18n(); return /FBAN|FBAV|FB_IAB|Messenger|Instagram/.test(navigator.userAgent) ? <p className="note">{t("inApp")}</p> : null; };
/** A text box that offers matches as big tap targets instead of the browser's own list. */
export function Pick({ label, v, set, list }: { label: string; v: string; set: (v: string) => void; list: { name: string; sub?: string }[] }) {
  const [on, setOn] = useState(false), q = v.trim().toLowerCase();
  const hits = on ? list.filter((x) => x.name.toLowerCase().includes(q) && x.name.toLowerCase() !== q).slice(0, 5) : [];
  return <div className="pick" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOn(false); }}>
    <label className="field"><span>{label}</span><input value={v} autoComplete="off" onFocus={() => setOn(true)} onChange={(e) => { set(e.target.value); setOn(true); }} /></label>
    {hits.length > 0 && <div className="hits">{hits.map((h) => <button type="button" key={h.name} onMouseDown={(e) => e.preventDefault()} onClick={() => { set(h.name); setOn(false); }}><b>{h.name}</b>{h.sub && <span>{h.sub}</span>}</button>)}</div>}
  </div>;
}
export const uid = () => crypto.randomUUID();
/** Keeps a list of names free of repeats that differ only in case or spaces. */
export const uniq = (a: string[]) => [...new Map(a.filter((x) => x.trim()).map((x) => [key(x), { name: x.trim() }])).values()];
export const statusKey: Record<Status, Key> = { prebooked: "prebooked", sold: "toDeliver", delivered: "delivered", cancelled: "cancelled", returned: "returned" };
export const Pill = ({ s }: { s: Status }) => { const { t } = useI18n(); return <span className={"pill " + s}>{t(statusKey[s])}</span>; };
export const initials = (s: string) => s.trim().split(/\s+/).slice(0, 3).map((w) => [...w][0]).join("").toUpperCase();
type Offer = Event & { prompt: () => Promise<unknown> };
/** offer is set when the browser lets this page show its own install prompt. */
export function useInstall() {
  const w = window as unknown as { installOffer?: Offer }, [offer, setOffer] = useState(w.installOffer);
  useEffect(() => { const f = () => setOffer(w.installOffer), done = () => { w.installOffer = undefined; f(); }; addEventListener("installoffer", f); addEventListener("appinstalled", done); return () => { removeEventListener("installoffer", f); removeEventListener("appinstalled", done); }; }, []);
  // The browser accepts one prompt per offer.
  const install = offer && (async () => { w.installOffer = undefined; dispatchEvent(new Event("installoffer")); await offer.prompt(); });
  return { install, installed: matchMedia("(display-mode: standalone)").matches };
}
export function LangToggle({ set }: { set: (l: "en" | "bn") => void }) {
  const { lang } = useI18n();
  return <div className="lang" role="group" aria-label="Language / ভাষা"><button aria-pressed={lang === "bn"} onClick={() => set("bn")} lang="bn">বাংলা</button><button aria-pressed={lang === "en"} onClick={() => set("en")} lang="en">EN</button></div>;
}
