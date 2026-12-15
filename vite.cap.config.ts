/**
 * Separate Vite config for the OFFLINE (Capacitor / APK) bundle.
 *
 * The normal `vite.config.ts` is driven by @lovable.dev/vite-tanstack-config,
 * which wires TanStack Start + nitro and always emits an SSR server bundle
 * (.output/server) with no static HTML entry. A packaged Android app cannot run
 * a server, so this config builds the same UI as a plain client-side SPA into
 * dist-cap/ and gives Capacitor a webDir it can copy into assets/public.
 *
 * Two deliberate differences from the web build:
 *  1. `@tanstack/react-start` resolves to ./cap/react-start-shim.ts, so the
 *     hosted AI server function cannot exist in the APK bundle at all.
 *  2. base is "./" so assets load regardless of the WebView's serving root.
 *
 * Build: bun run build:apk-web
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const capRoot = path.join(here, "cap");

export default defineConfig({
  // root = cap/ so that cap/index.html lands at dist-cap/index.html
  root: capRoot,
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      {
        find: "@tanstack/react-start",
        replacement: path.join(capRoot, "react-start-shim.ts"),
      },
      // Must precede the generic "@/" alias: keeps the hosted-AI module (and its
      // endpoint URL, model name and prompt) out of the APK bytes entirely.
      {
        find: /^@\/lib\/analyze\.functions$/,
        replacement: path.join(capRoot, "no-ai.ts"),
      },
      { find: /^@\//, replacement: path.join(here, "src") + "/" },
    ],
    dedupe: ["react", "react-dom", "@tanstack/react-router", "@tanstack/react-query"],
  },
  build: {
    outDir: path.join(here, "dist-cap"),
    emptyOutDir: true,
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: path.join(capRoot, "index.html"),
    },
  },
  server: { host: "127.0.0.1" },
});
