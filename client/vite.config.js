import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The dev server forwards /api and /socket.io to the Node API, so cookies just work.
const API = process.env.VITE_API_TARGET ?? "http://localhost:4000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: API, changeOrigin: true },
      "/socket.io": { target: API, ws: true, changeOrigin: true },
    },
  },
});
