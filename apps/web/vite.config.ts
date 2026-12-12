import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const apiPort = process.env.ZK_API_PORT ?? "3001";
const webPort = Number.parseInt(process.env.ZK_WEB_PORT ?? "3000", 10);

export default defineConfig({
  plugins: [react()],
  // Contratos compartilhados são type-only (import type) — resolvidos pelo TS.
  resolve: {
    alias: {
      "@zkshared": path.resolve(__dirname, "../../packages/shared/src/index.ts"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: webPort,
    proxy: {
      "/api": { target: `http://127.0.0.1:${apiPort}`, changeOrigin: true },
    },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
