import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { copyFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import type { Plugin } from "vite";
import { analyze } from "./server/analyze.ts";
import { ask } from "./server/ask.ts";
import { claims, research } from "./server/ideas.ts";
import { readBoard, saveBoard, status, withCache } from "./server/study.ts";
import { read, recheck, recommend } from "./server/trail.ts";

function spaFallback() {
  return {
    name: "spa-404",
    closeBundle() {
      copyFileSync("dist/index.html", "dist/404.html");
    },
  };
}

/** JSON POST endpoints on the dev server: the canvas asks questions, the source map analyzes sources. */
function apiRoutes(): Plugin {
  const routes: Record<string, (body: never) => Promise<unknown>> = {
    "/api/ask": ask,
    "/api/analyze": analyze,
    "/api/recheck": recheck,
    "/api/recommend": recommend,
    "/api/read": read,
    "/api/claims": claims,
    "/api/research": research,
  };
  return {
    name: "api-routes",
    configureServer(server) {
      for (const [path, handler] of Object.entries(routes)) {
        server.middlewares.use(path, (req, res) => {
          if (req.method !== "POST") {
            res.statusCode = 405;
            res.end();
            return;
          }
          let raw = "";
          req.on("data", (chunk) => (raw += chunk));
          req.on("end", async () => {
            let result;
            try {
              const body = JSON.parse(raw) as never;
              result = await withCache(path, raw, () => handler(body));
            } catch {
              result = { error: "Bad request." };
            }
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(result));
          });
        });
      }

      // Local user testing: what is saved, and the prepared boards. See server/study.ts.
      server.middlewares.use("/api/study/status", (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(status()));
      });
      server.middlewares.use("/api/study/board", (req, res) => {
        const url = new URL(req.url ?? "", "http://localhost");
        const app = url.searchParams.get("app") ?? "";
        const topic = url.searchParams.get("topic") ?? "";
        res.setHeader("Content-Type", "application/json");
        if (req.method === "GET") {
          const data = readBoard(app, topic);
          res.statusCode = data ? 200 : 404;
          res.end(data ?? JSON.stringify({ error: "No saved board." }));
          return;
        }
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end();
          return;
        }
        let raw = "";
        req.on("data", (chunk) => (raw += chunk));
        req.on("end", () => {
          let ok = false;
          try {
            ok = saveBoard(app, topic, raw);
          } catch {
            ok = false;
          }
          res.statusCode = ok ? 200 : 400;
          res.end(JSON.stringify(ok ? { ok } : { error: "Could not save the board." }));
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // ANTHROPIC_API_KEY from .env.local, for the dev server only. Never exposed to the page.
  const env = loadEnv(mode, process.cwd(), "");
  if (env.ANTHROPIC_API_KEY) process.env.ANTHROPIC_API_KEY = env.ANTHROPIC_API_KEY;
  if (env.STUDY_AI) process.env.STUDY_AI = env.STUDY_AI;
  // BASE_PATH lets the static build live under a sub-path, such as GitHub Pages'
  // /thesis-prototype/. Locally it stays at the root.
  return { base: process.env.BASE_PATH || "/", plugins: [react(), tailwindcss(), spaFallback(), apiRoutes()] };
});
