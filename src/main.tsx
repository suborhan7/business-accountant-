import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/anek-bangla/wght.css";
import "./styles.css";
import * as api from "#api";
import { I18nCtx, STRINGS, makeI18n, useI18n, type Key, type Lang } from "./lib/i18n";
import { applyPatch, calc, emptyBook, invert, type Book, type Patch } from "./lib/logic";
import { AppCtx, Form, Icon, InApp, Inp, LangToggle, PwInp, initials, type SheetState } from "./ui";
import { Money } from "./accounts";
import { Cars, Home, Orders, type CarFilter, type Go, type OrderFilter } from "./pages";
import { Sheets } from "./sheets";

type Tab = "home" | "cars" | "orders" | "money";
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const Mark = ({ name }: { name?: string }) => <span className="mark" aria-hidden="true">{name ? initials(name) : "BDC"}</span>;

function Root() {
  const [lang, setLang] = useState<Lang>(() => (store.get("lang") as Lang) || (navigator.language.startsWith("bn") ? "bn" : "en")), i18n = useMemo(() => makeI18n(lang), [lang]);
  const [user, setUser] = useState<string | null | undefined>(undefined), [code, setCode] = useState(() => /^#join=([0-9a-f]{48})$/.exec(location.hash)?.[1] ?? "");
  useEffect(() => { document.documentElement.lang = lang; store.set("lang", lang); }, [lang]);
  useEffect(() => api.onUser(setUser), []);
  const done = () => { history.replaceState(null, "", "/"); setCode(""); };
  return <I18nCtx value={i18n}>{code ? <Join code={code} setLang={setLang} done={done} /> : user === undefined ? <Wait /> : user ? <Shell key={user} setLang={setLang} /> : <SignIn setLang={setLang} />}</I18nCtx>;
}
const Wait = () => { const { t } = useI18n(); return <div className="wait"><Mark /><p>{t("loading")}</p></div>; };
const Door = ({ setLang, title, children }: { setLang: (l: Lang) => void; title: string; children: React.ReactNode }) => { const { t } = useI18n(); return <div className="door"><header><Mark /><LangToggle set={setLang} /></header><h1>{title}</h1><p>{t("tagline")}</p><div className="panel"><InApp />{children}</div></div>; };
const say = (t: (k: Key) => string, e: unknown) => { const k = "e_" + (e instanceof api.ApiError ? e.code : "save"); return t((k in STRINGS ? k : "e_save") as Key); };

function SignIn({ setLang }: { setLang: (l: Lang) => void }) {
  const { t } = useI18n(), [email, setE] = useState(""), [pw, setP] = useState("");
  return <Door setLang={setLang} title={t("app")}><Form label={t("signIn")} submit={async () => { try { await api.signIn(email, pw); } catch (e) { return say(t, e); } }}><Inp label={t("email")} type="email" auto="username" v={email} set={setE} /><PwInp label={t("password")} auto="current-password" v={pw} set={setP} /><p className="sub">{t("forgot")}</p></Form></Door>;
}
function Join({ code, setLang, done }: { code: string; setLang: (l: Lang) => void; done: () => void }) {
  const { t } = useI18n(), [kind, setKind] = useState<api.LinkKind | null>(null), [bad, setBad] = useState<unknown>(null), [f, setF] = useState({ shop: "", name: "", email: "", password: "" });
  useEffect(() => { api.checkLink(code).then(setKind, setBad); }, [code]);
  if (bad) return <Door setLang={setLang} title={t("app")}><p className="err">{say(t, bad)}</p><button className="btn main" onClick={done}>{t("signIn")}</button></Door>;
  if (!kind) return <Wait />;
  return <Door setLang={setLang} title={t(kind === "reset" ? "newPassword" : kind === "shop" ? "openShop" : "makeLogin")}><Form label={t("enter")} submit={async () => { try { await api.join({ code, ...f }); done(); } catch (e) { return say(t, e); } }}>
    {kind === "shop" && <Inp label={t("shopName")} v={f.shop} set={(shop) => setF({ ...f, shop })} />}
    {kind !== "reset" && <><Inp label={t("yourName")} auto="name" v={f.name} set={(name) => setF({ ...f, name })} /><Inp label={t("email")} type="email" auto="username" v={f.email} set={(email) => setF({ ...f, email })} /></>}
    <PwInp label={t("password")} hint={t("pwHelp")} auto="new-password" v={f.password} set={(password) => setF({ ...f, password })} /></Form></Door>;
}

function Ask({ keep, leave }: { keep: () => void; leave: () => void }) {
  const { t } = useI18n(), ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className="ask" aria-label={t("notSaved")} onCancel={(e) => { e.preventDefault(); keep(); }}><h2>{t("notSaved")}</h2><button className="btn main" onClick={keep}>{t("keep")}</button><button className="btn danger" onClick={leave}>{t("leave")}</button></dialog>;
}
function Shell({ setLang }: { setLang: (l: Lang) => void }) {
  const i = useI18n(), { t } = i, [book, setBook] = useState<Book | null>(null), [shop, setShop] = useState<api.Shop | null>(null), [state, setState] = useState<"ok" | "offline" | "stranger">("ok");
  const [tab, setTab] = useState<Tab>(() => history.state?.tab ?? "home"), [sheet, setSheet] = useState<SheetState | null>(null), [ask, setAsk] = useState<{ to: SheetState | null } | null>(null), [toast, setToast] = useState<{ k: Key; undo?: Patch } | null>(null);
  const [cf, setCf] = useState<CarFilter>("all"), [of, setOf] = useState<OrderFilter>("all"), [cq, setCq] = useState(""), [oq, setOq] = useState("");
  const now = useRef<Book>(emptyBook()), saves = useRef(0), dirty = useRef(false);
  // The phone's Back button closes the open sheet first, then returns to Home, and only then leaves.
  const show = useCallback((s: SheetState | null) => {
    dirty.current = false; setAsk(null); setSheet(s);
    if (s && !history.state?.sheet) history.pushState({ ...history.state, sheet: true }, "");
    if (!s && history.state?.sheet) history.back();
  }, []);
  const open = useCallback((s: SheetState | null) => { if (dirty.current) setAsk({ to: s }); else show(s); }, [show]);
  const toTab = (k: Tab) => { setTab(k); scrollTo(0, 0); if (k === "home") { if (history.state?.tab) history.back(); } else if (history.state?.tab) history.replaceState({ tab: k }, ""); else history.pushState({ tab: k }, ""); };
  useEffect(() => {
    if (history.state?.sheet) history.replaceState({ ...history.state, sheet: false }, "");
    const back = () => {
      if (dirty.current) { history.pushState({ ...history.state, sheet: true }, ""); return setAsk({ to: null }); }
      setTab(history.state?.tab ?? "home"); setSheet(null); setAsk(null);
    };
    addEventListener("popstate", back); return () => removeEventListener("popstate", back);
  }, []);
  const put = (b: Book) => { now.current = b; setBook(b); };
  const refresh = useCallback(async () => {
    const before = saves.current;
    try {
      if (!(await api.getMembers()).length) return setState("stranger");
      const [b, s] = await Promise.all([api.load(), api.getShop()]);
      // A save that finished while this was loading is newer, so read again instead of showing the older copy.
      if (before !== saves.current) return void refresh();
      put(b); setShop(s); setState("ok");
    } catch { setState("offline"); }
  }, []);
  useEffect(() => { refresh(); return api.watch(refresh); }, [refresh]);
  useEffect(() => { if (!toast) return; const h = setTimeout(() => setToast(null), toast.undo ? 8000 : 4000); return () => clearTimeout(h); }, [toast]);
  const commit = useCallback(async (p: Patch, k?: Key) => { const undo = invert(now.current, p); saves.current++; try { await api.save(p); } finally { saves.current++; } put(applyPatch(now.current, p)); if (k) dirty.current = false; if (k) setToast({ k, undo }); }, []);
  const c = useMemo(() => calc(book ?? emptyBook()), [book]);
  const go: Go = (to, filter, q = "") => { if (to === "cars") { setCf((filter as CarFilter) ?? "all"); setCq(q); } if (to === "orders") { setOf((filter as OrderFilter) ?? "all"); setOq(q); } toTab(to); };
  if (state === "stranger") return <Door setLang={setLang} title={t("app")}><p className="err">{t("e_member")}</p><button className="btn" onClick={() => api.signOut()}>{t("signOut")}</button></Door>;
  if (!book) return state === "offline" ? <div className="wait"><Mark /><p>{t("offline")}</p><button className="btn" onClick={refresh}>{t("retry")}</button></div> : <Wait />;
  const nav = (k: Tab) => <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => toTab(k)}><Icon n={k} />{t(k)}</button>;
  return <AppCtx value={{ shop, reload: refresh, book, c, commit, open, notify: (k) => setToast({ k }), dirty }}>
    <header className="top"><Mark name={shop?.name} /><h1>{t(tab === "home" ? "app" : tab)}</h1><LangToggle set={setLang} /><button className="icon" aria-label={t("account")} onClick={() => open({ k: "account" })}><Icon n="user" /></button></header>
    {state === "offline" && <p className="offline" role="status">{t("offline")}</p>}
    <main>{tab === "home" ? <Home go={go} /> : tab === "cars" ? <Cars f={cf} setF={setCf} q={cq} setQ={setCq} /> : tab === "orders" ? <Orders f={of} setF={setOf} q={oq} setQ={setOq} /> : <Money go={go} />}</main>
    <nav>{nav("home")}{nav("cars")}<button className="plus" aria-label={t("add")} onClick={() => open({ k: "add" })}><Icon n="add" s={28} /></button>{nav("orders")}{nav("money")}</nav>
    {sheet && <Sheets key={JSON.stringify(sheet)} s={sheet} />}
    {ask && <Ask keep={() => setAsk(null)} leave={() => show(ask.to)} />}
    {toast && <div className="toast" role="status" popover="manual" ref={(e) => { if (e?.isConnected) { e.hidePopover(); e.showPopover(); } }}><span>{t(toast.k)}</span>{toast.undo && <button onClick={async () => { const u = toast.undo!; setToast(null); try { await commit(u); setToast({ k: "undone" }); } catch { setToast({ k: "e_save" }); } }}>{t("undo")}</button>}</div>}
  </AppCtx>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
