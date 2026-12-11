import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env, repoRoot } from "./config/env";
import { ensureReady } from "./db/ready";
import { corsGuard, corsOptions } from "./middleware/cors";
import { apiNotFound, errorHandler } from "./middleware/error";
import authRouter from "./modules/auth/auth.routes";
import publicRouter from "./modules/public/public.routes";
import { publicMediaRouter } from "./modules/media/media.routes";
import workimagesRouter from "./modules/workimages/workimages.routes";
import adminRouter from "./routes/admin";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (env.TRUST_PROXY) app.set("trust proxy", 1);

  app.use(corsGuard);
  app.use(cors(corsOptions));
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // Public liveness probe — no business data, no DB dependency.
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Self-healing readiness gate for all other API routes.
  app.use("/api", (req, res, next) => {
    if (req.path === "/health") {
      next();
      return;
    }
    ensureReady()
      .then((ready) => {
        if (!ready) {
          res.status(503).json({ error: "Database is not ready", code: "DB_NOT_READY" });
          return;
        }
        next();
      })
      .catch(next);
  });

  app.use("/api/auth", authRouter);
  app.use("/api/public", publicRouter);
  app.use("/api/media", publicMediaRouter);
  app.use("/api/workimages", workimagesRouter);
  app.use("/api/admin", adminRouter);

  // Public uploads are served statically; private work images are explicitly blocked.
  app.use(
    "/uploads",
    (req, res, next) => {
      if (req.path.startsWith("/work/")) {
        res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
        return;
      }
      next();
    },
    express.static(env.uploadsDir, { fallthrough: true, maxAge: "7d" }),
  );

  app.use("/api", apiNotFound);

  // Single-process deployment: serve the built SPA when available.
  const clientDist = path.resolve(repoRoot, "client", "dist");
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { maxAge: "1h" }));
    app.get("*", (req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api") || req.path.startsWith("/uploads")) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: "Route not found", code: "NOT_FOUND" });
  });

  app.use(errorHandler);
  return app;
}
