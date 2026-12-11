import crypto from "node:crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { MeDTO } from "@avtoservis/shared";
import { db } from "../../db";
import { env } from "../../config/env";
import { ApiError } from "../../lib/errors";
import { asyncHandler } from "../../lib/http";
import { parseBody } from "../../middleware/validate";
import { toMeDTO, type UserRow } from "../../lib/dto";
import {
  assertLoginAllowed,
  clearLoginAccount,
  recordLoginFailure,
} from "../../middleware/rateLimit";
import {
  clearAuthCookie,
  issueSession,
  revokeToken,
  revokeUserSessions,
  setAuthCookie,
  type SessionUser,
} from "../../auth/tokens";
import { authenticate, optionalAuth } from "../../auth/middleware";

const router = Router();

// Valid bcrypt hash (of a random dummy value) used to keep failed-login timing uniform.
const DUMMY_HASH = "$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

const credentialsSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

const usernameSchema = z
  .string()
  .trim()
  .min(3, "Login kamida 3 belgidan iborat bo'lishi kerak")
  .max(50)
  .regex(/^[a-zA-Z0-9_.-]+$/, "Login faqat harflar, raqamlar, _ . - belgilaridan iborat bo'lishi mumkin");

const passwordSchema = z.string().min(8, "Parol kamida 8 belgidan iborat bo'lishi kerak").max(200);

const setupSchema = z.object({
  secret: z.string().max(200).optional(),
  fullName: z.string().trim().min(2).max(120),
  username: usernameSchema,
  email: z.string().trim().email().max(254).optional().or(z.literal("")),
  password: passwordSchema,
});

const applySchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(5).max(40),
  email: z.string().trim().email().max(254).optional().or(z.literal("")),
  username: usernameSchema,
  password: passwordSchema,
  specialty: z.string().trim().max(120).optional().default(""),
  message: z.string().trim().max(2000).optional().default(""),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
});

function sessionUserFromRow(row: UserRow): SessionUser {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    permissions: toMeDTO(row).permissions,
    isActive: row.is_active,
  };
}

function safeSecretEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const SELECT_USER = `SELECT id, full_name, username, email, role, permissions, is_active, created_at FROM users`;

async function usersCount(): Promise<number> {
  const row = await db.prepare("SELECT count(*)::int AS count FROM users").get<{ count: number }>();
  return row?.count ?? 0;
}

async function assertUsernameAvailable(username: string): Promise<void> {
  const user = await db.prepare("SELECT id FROM users WHERE lower(username) = lower(?)").get(username);
  if (user) throw new ApiError(409, "Bu login allaqachon band", "USERNAME_TAKEN");
  const application = await db
    .prepare("SELECT id FROM master_applications WHERE lower(username) = lower(?) AND status IN ('pending','approved')")
    .get(username);
  if (application) throw new ApiError(409, "Bu login bo'yicha ariza mavjud", "USERNAME_TAKEN");
}

async function assertEmailAvailable(email: string | null): Promise<void> {
  if (!email) return;
  const user = await db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(email);
  if (user) throw new ApiError(409, "Bu email allaqachon band", "EMAIL_TAKEN");
  const application = await db
    .prepare("SELECT id FROM master_applications WHERE lower(email) = lower(?) AND status IN ('pending','approved')")
    .get(email);
  if (application) throw new ApiError(409, "Bu email bo'yicha ariza mavjud", "EMAIL_TAKEN");
}

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const input = parseBody(credentialsSchema, req);
    const ip = req.ip ?? "unknown";
    await assertLoginAllowed(input.username, ip);

    const row = await db
      .prepare(
        `SELECT id, full_name, username, email, role, permissions, is_active, created_at, password_hash
           FROM users WHERE lower(username) = lower(?)`,
      )
      .get<UserRow & { password_hash: string }>(input.username);

    const passwordOk = await bcrypt.compare(input.password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !passwordOk) {
      await recordLoginFailure(input.username, ip);
      throw new ApiError(401, "Login yoki parol noto'g'ri", "INVALID_CREDENTIALS");
    }
    if (!row.is_active) {
      throw new ApiError(403, "Hisob faol emas. Administratorga murojaat qiling.", "ACCOUNT_DISABLED");
    }

    await clearLoginAccount(input.username);
    const sessionUser = sessionUserFromRow(row);
    const { token, expiresAt } = await issueSession(sessionUser);
    setAuthCookie(res, token);
    res.json({ user: toMeDTO(row) satisfies MeDTO, token, expiresAt });
  }),
);

router.post(
  "/logout",
  optionalAuth,
  asyncHandler(async (req, res) => {
    if (req.tokenId) await revokeToken(req.tokenId);
    clearAuthCookie(res);
    res.status(204).end();
  }),
);

router.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const row = await db.prepare(`${SELECT_USER} WHERE id = ?`).get<UserRow>(req.user!.id);
    if (!row) throw new ApiError(401, "Session topilmadi", "UNAUTHORIZED");
    res.json({ user: toMeDTO(row) });
  }),
);

router.get(
  "/setup-status",
  asyncHandler(async (_req, res) => {
    const count = await usersCount();
    const requiresSecret = Boolean(env.SETUP_SECRET) || env.isProd;
    res.json({
      needsSetup: count === 0,
      requiresSecret,
      setupAllowed: count === 0 && (!env.isProd || Boolean(env.SETUP_SECRET)),
    });
  }),
);

router.post(
  "/setup",
  asyncHandler(async (req, res) => {
    const input = parseBody(setupSchema, req);
    if ((await usersCount()) > 0) {
      throw new ApiError(409, "Tizim allaqachon sozlangan", "ALREADY_SETUP");
    }
    if (env.isProd && !env.SETUP_SECRET) {
      throw new ApiError(503, "SETUP_SECRET sozlanmagan", "SETUP_DISABLED");
    }
    if (env.SETUP_SECRET) {
      if (!input.secret || !safeSecretEqual(input.secret, env.SETUP_SECRET)) {
        throw new ApiError(403, "Setup secret noto'g'ri", "INVALID_SETUP_SECRET");
      }
    }

    const email = input.email?.trim() ? input.email.trim() : null;
    const hash = await bcrypt.hash(input.password, 10);
    const inserted = await db
      .prepare(
        `INSERT INTO users (full_name, username, email, password_hash, role, permissions, is_active)
         VALUES (?, ?, ?, ?, 'super_admin', '[]', TRUE)
         RETURNING id`,
      )
      .one<{ id: number }>(input.fullName, input.username, email, hash);
    const row = await db.prepare(`${SELECT_USER} WHERE id = ?`).get<UserRow>(inserted.id);
    if (!row) throw new ApiError(500, "Setup failed");

    const { token, expiresAt } = await issueSession(sessionUserFromRow(row));
    setAuthCookie(res, token);
    res.status(201).json({ user: toMeDTO(row), token, expiresAt });
  }),
);

router.post(
  "/apply",
  asyncHandler(async (req, res) => {
    const input = parseBody(applySchema, req);
    const email = input.email?.trim() ? input.email.trim() : null;
    await assertUsernameAvailable(input.username);
    await assertEmailAvailable(email);
    const hash = await bcrypt.hash(input.password, 10);
    await db
      .prepare(
        `INSERT INTO master_applications (full_name, phone, email, username, password_hash, specialty, message, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      )
      .run(input.fullName, input.phone, email, input.username, hash, input.specialty, input.message);
    res.status(201).json({ ok: true, message: "Ariza yuborildi. Administrator ko'rib chiqadi." });
  }),
);

export const changePasswordHandler = asyncHandler(async (req, res) => {
  const input = parseBody(changePasswordSchema, req);
  const row = await db
    .prepare("SELECT id, password_hash FROM users WHERE id = ?")
    .get<{ id: number; password_hash: string }>(req.user!.id);
  if (!row) throw new ApiError(404, "Foydalanuvchi topilmadi");
  const ok = await bcrypt.compare(input.currentPassword, row.password_hash);
  if (!ok) throw new ApiError(400, "Joriy parol noto'g'ri", "INVALID_PASSWORD");
  if (input.currentPassword === input.newPassword) {
    throw new ApiError(400, "Yangi parol joriy paroldan farq qilishi kerak", "SAME_PASSWORD");
  }
  const hash = await bcrypt.hash(input.newPassword, 10);
  await db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, row.id);
  await revokeUserSessions(row.id);
  clearAuthCookie(res);
  res.json({ ok: true, message: "Parol o'zgartirildi. Qayta login qiling." });
});

export { assertUsernameAvailable, assertEmailAvailable, passwordSchema, usernameSchema };
export default router;
