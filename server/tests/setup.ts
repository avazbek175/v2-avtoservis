import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const info = JSON.parse(fs.readFileSync(path.join(HERE, ".pg.json"), "utf8")) as {
  port: number;
  database: string;
  user: string;
  password: string;
};

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = `postgres://${info.user}:${info.password}@127.0.0.1:${info.port}/${info.database}`;
process.env.JWT_SECRET = "test-jwt-secret-that-is-long-enough-123456";
process.env.SETUP_SECRET = "test-setup-secret";
process.env.DEBT_DELETE_PASS_KEY = "test-pass-key";
process.env.LOGIN_RATE_LIMIT_MAX = "1000";
process.env.LOGIN_RATE_LIMIT_IP_MAX = "5000";
process.env.DEBT_DELETE_RATE_LIMIT_MAX = "1000";
process.env.DATA_DIR = path.join(os.tmpdir(), "avtoservis-test-data");
process.env.UPLOADS_DIR = path.join(os.tmpdir(), "avtoservis-test-uploads");
