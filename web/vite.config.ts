import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In dev, Vite serves the SPA on :5173 and proxies API/WS to the FastAPI backend
// on :8000. In prod, FastAPI serves the built `dist/` and this proxy is unused.
// `RR_API` (in the environment or `web/.env`) retargets the proxy when the
// backend is running somewhere else — a second worktree, a busy port.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, new URL(".", import.meta.url).pathname, ""), ...process.env };
  const api = env.RR_API || "http://localhost:8000";
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": api,
        "/ws": { target: api.replace(/^http/, "ws"), ws: true },
      },
    },
  };
});
