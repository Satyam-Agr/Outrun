import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

const API = "http://localhost:8787";
const useHttps = process.env.HTTPS === "1";

export default defineConfig({
  root: "web",
  envDir: "..",
  publicDir: "../public",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    target: "es2022",
  },
  plugins: [react(), tailwind(), ...(useHttps ? [basicSsl()] : [])],
  server: {
    port: 5173,
    proxy: {
      "/api": API,
      "/tracker/api": API,
      "/ws": {
        target: API,
        ws: true,
      },
    },
  },
});
