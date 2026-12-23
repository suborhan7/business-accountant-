import { createClient } from "@supabase/supabase-js";
import { TABLES, emptyBook, type Book, type Patch } from "./logic";

const url = import.meta.env.VITE_SUPABASE_URL as string, anon = import.meta.env.VITE_SUPABASE_KEY as string;
const sb = createClient(url, anon);
export type Shop = { id: string; name: string; host: boolean };
export type LinkKind = "partner" | "reset" | "shop";
export type Member = { user_id: string; name: string };
export class ApiError extends Error { constructor(public code: string) { super(code); } }

export const onUser = (f: (id: string | null) => void) => {
  const { data } = sb.auth.onAuthStateChange((_e, s) => f(s?.user.id ?? null));
  return () => data.subscription.unsubscribe();
};
export async function signIn(email: string, password: string) {
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new ApiError(error.code === "invalid_credentials" ? "login" : "save");
}
export const signOut = () => sb.auth.signOut({ scope: "local" });

async function callJoin(body: object) {
  const r = await fetch(`${url}/functions/v1/join`, { method: "POST", headers: { "Content-Type": "application/json", apikey: anon }, body: JSON.stringify(body) }).catch(() => { throw new ApiError("save"); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(["link", "password", "email", "input"].includes(j.error) ? j.error : "save");
  return j as { reset?: boolean; shop?: boolean; email?: string };
}
export async function checkLink(code: string): Promise<LinkKind> { const j = await callJoin({ code, check: true }); return j.reset ? "reset" : j.shop ? "shop" : "partner"; }
export async function join(v: { code: string; shop: string; name: string; email: string; password: string }) {
  const { email } = await callJoin(v);
  await signIn(email!, v.password);
}
export async function makeInvite(resetFor: string | null) {
  const { data, error } = await sb.rpc("create_invite", { reset_for: resetFor });
  if (error) throw new ApiError("save");
  return `${location.origin}/#join=${data}`;
}
export async function makeShopInvite() {
  const { data, error } = await sb.rpc("create_shop_invite");
  if (error) throw new ApiError("save");
  return `${location.origin}/#join=${data}`;
}
/** The signed-in person's shop, or null while the database does not have shops yet. */
export async function getShop(): Promise<Shop | null> {
  const { data } = await sb.from("books").select("id,name,host").maybeSingle();
  return data;
}
export async function renameShop(id: string, name: string) {
  const { error } = await sb.from("books").update({ name }).eq("id", id);
  if (error) throw new ApiError("save");
}
export async function getMembers(): Promise<Member[]> {
  const { data, error } = await sb.from("members").select("user_id,name").order("created_at");
  if (error) throw new ApiError("save");
  return data;
}

// The API returns at most 1,000 rows at a time, so read every table page by page.
async function readAll(table: string) {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select("*").order("id").range(from, from + 999);
    if (error) throw new ApiError("save");
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
export async function load(): Promise<Book> {
  const all = await Promise.all(TABLES.map(readAll)), b = emptyBook();
  TABLES.forEach((t, i) => ((b as Record<string, unknown>)[t] = all[i]));
  return b;
}
export async function save(p: Patch) {
  const { error } = await sb.rpc("save", { p });
  if (error) throw new ApiError("save");
}
/** Calls back shortly after anyone changes the book, and when the connection returns. */
export function watch(f: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const soon = () => { clearTimeout(timer); timer = setTimeout(f, 400); };
  const ch = sb.channel("book").on("postgres_changes", { event: "*", schema: "public" }, soon).subscribe((s) => s === "SUBSCRIBED" && soon());
  const seen = () => document.visibilityState === "visible" && soon();
  document.addEventListener("visibilitychange", seen); addEventListener("online", soon);
  return () => { clearTimeout(timer); sb.removeChannel(ch); document.removeEventListener("visibilitychange", seen); removeEventListener("online", soon); };
}
