/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  // En producción el sitio se sirve desde GitHub Pages bajo /discordia-backoffice/.
  base: mode === "production" ? "/discordia-backoffice/" : "/",
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    coverage: {
      reporter: ["text", "json-summary"],
    },
  },
}));
