import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// `vite --mode mock` runs the screens on made-up data kept in memory, with no login or database.
export default defineConfig(({ mode }) => ({ plugins: [react()], resolve: { alias: { "#api": at(mode === "mock" ? "./tests/mock-api.ts" : "./src/lib/api.ts") } } }));
