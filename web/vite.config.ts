import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const webPort = Number(process.env.WORKBENCH_WEB_PORT ?? 5173);
const apiPort = Number(process.env.WORKBENCH_PORT ?? 4178);

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: webPort,
    proxy: { "/api": `http://127.0.0.1:${apiPort}` },
  },
  build: {
    outDir: "../dist/workbench",
    emptyOutDir: true,
  },
});
