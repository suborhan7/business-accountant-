// Turns a one-time link into a login. Public by design: the 192-bit code in the link is the proof.
import { createClient } from "npm:@supabase/supabase-js@2.110.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method" });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return reply(400, { error: "input" }); }
  const code = String(b?.code ?? ""), password = String(b?.password ?? ""), shop = String(b?.shop ?? "").trim().slice(0, 60), name = String(b?.name ?? "").trim().slice(0, 60), email = String(b?.email ?? "").trim().toLowerCase();
  if (!/^[0-9a-f]{48}$/.test(code)) return reply(400, { error: "link" });
  if (!b.check && (password.length < 8 || password.length > 72)) return reply(400, { error: "password" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const { data: seen } = await db.from("invites").select("*").eq("code_hash", hash).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!seen) return reply(400, { error: "link" });
  if (b.check) return reply(200, { reset: !!seen.reset_user, shop: !!seen.new_shop });
  if (!seen.reset_user && (!name || (seen.new_shop && !shop) || !/^\S+@\S+\.\S+$/.test(email))) return reply(400, { error: "input" });

  // Deleting is the claim, so two people cannot use one link. It is put back if the login could not be made.
  const { data: inv } = await db.from("invites").delete().eq("code_hash", hash).select().maybeSingle();
  if (!inv) return reply(400, { error: "link" });
  const undo = () => db.from("invites").insert(inv);

  if (inv.reset_user) {
    const { data, error } = await db.auth.admin.updateUserById(inv.reset_user, { password });
    if (error) { await undo(); return reply(400, { error: error.code === "weak_password" ? "password" : "server" }); }
    return reply(200, { email: data.user.email });
  }
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) { await undo(); return reply(400, { error: error.code === "email_exists" ? "email" : error.code === "weak_password" ? "password" : "server" }); }
  let book = inv.book_id as string | null, made = false;
  if (inv.new_shop) { const { data: nb } = await db.from("books").insert({ name: shop }).select("id").maybeSingle(); book = nb?.id ?? null; made = !!book; }
  const { error: e2 } = inv.new_shop && !book ? { error: true } : await db.from("members").insert({ user_id: data.user.id, name, ...(book ? { book_id: book } : {}) });
  if (e2) { if (made) await db.from("books").delete().eq("id", book!); await db.auth.admin.deleteUser(data.user.id); await undo(); return reply(500, { error: "server" }); }
  return reply(200, { email });
});
