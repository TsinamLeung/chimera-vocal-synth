import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  worker: { format: "es" },
  build: { target: "es2022", sourcemap: true },
  server: { host: "0.0.0.0", port: 3000, strictPort: false, allowedHosts: true },
  preview: { host: "0.0.0.0", port: 3000, allowedHosts: true },
});
