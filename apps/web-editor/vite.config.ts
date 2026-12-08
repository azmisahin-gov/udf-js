import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import pkg from "./package.json";

export default defineConfig(({ mode }) => ({
  base: mode === "production" ? "/udf-js/editor/" : "/",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    sourcemap: true,
    manifest: "vite-manifest.json",
    rollupOptions: {
      output: {
        // Stable font names let the service worker precache them for offline PDF export.
        assetFileNames: (assetInfo) => {
          const name = assetInfo.names?.[0] ?? assetInfo.name ?? "";
          return /\.ttf$/i.test(name) ? "assets/fonts/[name][extname]" : "assets/[name]-[hash][extname]";
        }
      }
    }
  },
  // The hosted workspace proxies the dev server through its own domain.
  server: { allowedHosts: true }
}));
