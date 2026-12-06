import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import pkg from "./package.json";

export default defineConfig(({ mode }) => ({
  base: mode === "production" ? "/udf-js/editor/" : "/",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { sourcemap: true },
  // The hosted workspace proxies the dev server through its own domain.
  server: { allowedHosts: true }
}));
