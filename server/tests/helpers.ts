import request from "supertest";
import bcrypt from "bcryptjs";
import type { Test } from "supertest";
import { db } from "../src/db";
import { seed } from "../src/db/seed";
import { createApp } from "../src/app";
import { waitForReady } from "../src/db/ready";

export const app = createApp();
export const api = () => request(app);

export const ADMIN_USERNAME = "admin";
export const ADMIN_PASSWORD = "admin-password-123";
export const PASS_KEY = "test-pass-key";

const TRUNCATE = `
  TRUNCATE TABLE
    expense_audit_logs, expense_payments, expenses,
    debt_audit_logs, debt_payments, debts,
    inventory_audit_logs, service_materials, inventory_movements, inventory_products,
    work_log_images, work_logs,
    master_applications, sessions, media, users, settings
  RESTART IDENTITY CASCADE
`;

export async function resetDatabase(): Promise<void> {
  await waitForReady();
  await db.query(TRUNCATE);
  // Restore default site settings removed by the truncate (idempotent seed).
  await seed();
}

export async function createSuperAdmin(): Promise<{ id: number; username: string; password: string }> {
  const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const row = await db
    .prepare(
      `INSERT INTO users (full_name, username, email, password_hash, role, permissions, is_active)
       VALUES ('Test Admin', ?, 'admin@example.com', ?, 'super_admin', '[]', TRUE)
       RETURNING id`,
    )
    .one<{ id: number }>(ADMIN_USERNAME, hash);
  return { id: row.id, username: ADMIN_USERNAME, password: ADMIN_PASSWORD };
}

export async function createMaster(
  username: string,
  permissions: string[] = ["worklogs"],
  password = "master-password-123",
): Promise<{ id: number; username: string; password: string }> {
  const hash = await bcrypt.hash(password, 10);
  const row = await db
    .prepare(
      `INSERT INTO users (full_name, username, email, password_hash, role, permissions, is_active)
       VALUES (?, ?, NULL, ?, 'master', ?, TRUE) RETURNING id`,
    )
    .one<{ id: number }>(`Master ${username}`, username, hash, JSON.stringify(permissions));
  return { id: row.id, username, password };
}

export async function login(username: string, password: string): Promise<string> {
  const response = await api().post("/api/auth/login").send({ username, password });
  if (response.status !== 200) {
    throw new Error(`Login failed for ${username}: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return response.body.token as string;
}

export async function prepareAsSuperAdmin(): Promise<string> {
  await resetDatabase();
  const admin = await createSuperAdmin();
  return login(admin.username, admin.password);
}

export function beare(req: Test, token: string): Test {
  return req.set("Authorization", `Bearer ${token}`);
}

export function passKey(req: Test): Test {
  return req.set("X-Debt-Pass-Key", PASS_KEY);
}
