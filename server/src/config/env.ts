import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const SERVER_ROOT = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
const REPO_ROOT = path.resolve(SERVER_ROOT, "..");

// Process env always wins; server/.env is preferred over the repo root .env.
dotenv.config({ path: path.join(SERVER_ROOT, ".env") });
dotenv.config({ path: path.join(REPO_ROOT, ".env") });

function resolveDir(value: string, fallback: string): string {
  const raw = value.trim() || fallback;
  return path.isAbsolute(raw) ? raw : path.resolve(REPO_ROOT, raw);
}

const boolish = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const s = value.trim().toLowerCase();
    if (["1", "true", "yes", "on"].includes(s)) return true;
    if (["0", "false", "no", "off", ""].includes(s)) return false;
  }
  return value;
}, z.boolean());

const intish = (def: number, min = 0) =>
  z.preprocess((v) => (v === undefined || v === "" ? def : Number(v)), z.number().int().min(min));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: intish(4000, 1),
  APP_VERSION: z.string().default("2.0.0"),
  API_BASE_URL: z.string().default(""),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DATABASE_SSL: z
    .preprocess((v) => (v === undefined ? "auto" : String(v).toLowerCase()), z.enum(["auto", "true", "false"]))
    .default("auto"),
  DB_POOL_MAX: intish(10, 1),
  DB_IDLE_TIMEOUT_MS: intish(30_000, 0),
  DB_CONNECT_TIMEOUT_MS: intish(10_000, 0),
  DB_STARTUP_RETRY_MS: intish(500, 10),
  DB_STARTUP_RETRY_MAX_MS: intish(10_000, 100),
  DB_TRACE_QUERIES: boolish.default(false),

  JWT_SECRET: z.string().min(16).optional(),
  FRONTEND_URL: z.string().optional(),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  SETUP_SECRET: z.string().min(4).optional(),
  DEBT_DELETE_PASS_KEY: z.string().min(4).optional(),
  TRUST_PROXY: boolish.default(false),

  LOGIN_RATE_LIMIT_MAX: intish(10, 1),
  LOGIN_RATE_LIMIT_IP_MAX: intish(50, 1),
  LOGIN_RATE_WINDOW_MS: intish(15 * 60_000, 1000),
  DEBT_DELETE_RATE_LIMIT_MAX: intish(5, 1),
  DEBT_DELETE_RATE_WINDOW_MS: intish(15 * 60_000, 1000),

  REDIS_URL: z.string().url().optional(),

  DATA_DIR: z.string().default("server/data"),
  UPLOADS_DIR: z.string().default("server/uploads"),

  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_PUBLIC_BASE_URL: z.string().optional(),
  R2_PRIVATE_BUCKET: z.string().optional(),

  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type Env = z.infer<typeof schema> & {
  isProd: boolean;
  isTest: boolean;
  dataDir: string;
  uploadsDir: string;
};

function load(): Env {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const e = parsed.data;
  const isProd = e.NODE_ENV === "production";

  if (isProd) {
    const missing: string[] = [];
    if (!e.JWT_SECRET) missing.push("JWT_SECRET");
    if (!e.DEBT_DELETE_PASS_KEY) missing.push("DEBT_DELETE_PASS_KEY");
    if (missing.length) {
      throw new Error(`Missing required production secrets: ${missing.join(", ")}`);
    }
  }

  const dataDir = resolveDir(e.DATA_DIR, "server/data");
  const uploadsDir = resolveDir(e.UPLOADS_DIR, "server/uploads");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(uploadsDir, { recursive: true });

  return {
    ...e,
    CLIENT_ORIGIN: e.FRONTEND_URL?.trim() || e.CLIENT_ORIGIN,
    isProd,
    isTest: e.NODE_ENV === "test",
    dataDir,
    uploadsDir,
  };
}

export const env = load();
export const serverRoot = SERVER_ROOT;
export const repoRoot = REPO_ROOT;

/**
 * JWT secret resolution: explicit env in production, generated local key otherwise.
 * The file is created with restrictive permissions and never committed.
 */
export function jwtSecret(): string {
  if (env.JWT_SECRET) return env.JWT_SECRET;
  if (env.isTest) return "test-jwt-secret-that-is-long-enough-123456";
  const file = path.join(env.dataDir, "secret.key");
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    const secret = crypto.randomBytes(48).toString("hex");
    fs.writeFileSync(file, secret, { mode: 0o600 });
    return secret;
  }
}
