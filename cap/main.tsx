/**
 * Offline (Capacitor / APK) entry point.
 *
 * The web app is served through TanStack Start's SSR pipeline, which needs a
 * server. A packaged Android app has no server, so this entry mounts the same
 * `Index` screen directly as a plain client-side React tree, with
 * `@tanstack/react-start` replaced by `./react-start-shim` (see
 * vite.cap.config.ts). Result: camera, geotagging, the guided checklist and the
 * deterministic report builder all run on the device, and no hosted AI call
 * exists anywhere in this bundle.
 *
 * Build:  bun run build:apk-web   (vite build --config vite.cap.config.ts)
 * Output: dist-cap/  ->  Capacitor webDir
 */
import "../src/styles.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";

import { Index } from "../src/routes/index";

const queryClient = new QueryClient();

const container = document.getElementById("root");
if (!container) {
  throw new Error("capacitor entry: #root element missing from cap/index.html");
}

console.info("[StreetAudit] offline bundle — no hosted AI endpoint is present in this build");

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Index />
      <Toaster position="top-center" richColors />
    </QueryClientProvider>
  </StrictMode>,
);
