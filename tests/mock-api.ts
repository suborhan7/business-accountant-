// In-memory stand-in for src/lib/api.ts, used by `vite --mode mock`. All names and numbers are made up.
import { applyPatch, emptyBook, type Book, type Patch } from "../src/lib/logic";
export type Shop = { id: string; name: string; host: boolean };
export type LinkKind = "partner" | "reset" | "shop";
let shop: Shop = { id: "b1", name: "Bengal Diecast Club", host: true };
export const getShop = async () => shop;
export const renameShop = async (_id: string, name: string) => { shop = { ...shop, name }; };
export const makeShopInvite = async () => location.origin + "/#join=" + "b".repeat(48);
export type Member = { user_id: string; name: string };
export class ApiError extends Error { constructor(public code: string) { super(code); } }
const w = window as unknown as { failNext?: boolean; seed?: Book; book: Book };
w.book = { ...emptyBook(), ...w.seed };
let tell: (id: string | null) => void = () => {};
export const onUser = (f: (id: string | null) => void) => { tell = f; f(location.search.includes("out") ? null : "u1"); return () => {}; };
export const signIn = async (_e: string, p: string) => { if (p === "wrong") throw new ApiError("login"); tell("u1"); };
export const signOut = async () => tell(null);
export const checkLink = async (c: string) => { if (c.startsWith("0")) throw new ApiError("link"); return (c.startsWith("b") ? "shop" : "partner") as LinkKind; };
export const join = async (_v: object) => tell("u1");
export const makeInvite = async (_r: string | null) => location.origin + "/#join=" + "a".repeat(48);
export const getMembers = async (): Promise<Member[]> => [{ user_id: "u1", name: "Partner One" }, { user_id: "u2", name: "Partner Two" }];
export const load = async () => w.book;
export const save = async (p: Patch) => { if (w.failNext) { w.failNext = false; throw new ApiError("save"); } w.book = applyPatch(w.book, structuredClone(p)); };
export const watch = (_f: () => void) => () => {};
