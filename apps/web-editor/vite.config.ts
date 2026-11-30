import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  base: mode === "production" ? "/udf-js/editor/" : "/",
  plugins: [react()],
  build: { sourcemap: true }
}));
