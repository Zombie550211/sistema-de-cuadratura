import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // changeOrigin: false conserva el Host del navegador (como nginx en producción): el backend
    // rechaza escrituras cuyo Origin no coincide con el Host (freno de CSRF, app/core/csrf.py).
    proxy: { "/api": { target: process.env.VITE_API_PROXY ?? "http://localhost:8000", changeOrigin: false } },
  },
});
