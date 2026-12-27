import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  worker: {
    format: "es",
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  server: { port: 5173, strictPort: true },
});
