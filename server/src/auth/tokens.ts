import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import type { Response } from "express";
import type { Permission, Role } from "@avtoservis/shared";
import { env, jwtSecret } from "../config/env";
import { db } from "../db";

export const COOKIE_NAME = "avtoservis_token";
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface SessionUser {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  role: Role;
  permissions: Permission[];
  isActive: boolean;
}

interface TokenPayload {
  sub: string;
  jti: string;
  role: Role;
}

export function parsePermissions(raw: string | null | undefined): Permission[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is Permission => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.isProd,
    path: "/",
    maxAge: TOKEN_TTL_MS,
  };
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, cookieOptions());
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/" });
}

export async function issueSession(user: SessionUser): Promise<{ token: string; expiresAt: number }> {
  const jti = crypto.randomUUID();
  const expiresAt = Date.now() + TOKEN_TTL_MS;
  await db
    .prepare("INSERT INTO sessions (token_id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(jti, user.id, new Date().toISOString().slice(0, 19).replace("T", " "), expiresAt);

  const payload: TokenPayload = { sub: String(user.id), jti, role: user.role };
  const token = jwt.sign(payload, jwtSecret(), { expiresIn: "7d" });
  return { token, expiresAt };
}

export function readToken(headers: Record<string, unknown>, cookies: Record<string, unknown>): string | null {
  const authorization = headers.authorization;
  if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
    const token = authorization.slice(7).trim();
    if (token) return token;
  }
  const cookie = cookies?.[COOKIE_NAME];
  return typeof cookie === "string" && cookie ? cookie : null;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const payload = jwt.verify(token, jwtSecret()) as jwt.JwtPayload & Partial<TokenPayload>;
    if (!payload.sub || !payload.jti) return null;
    return { sub: String(payload.sub), jti: String(payload.jti), role: (payload.role as Role) ?? "master" };
  } catch {
    return null;
  }
}

export async function resolveSession(token: string): Promise<{ user: SessionUser; tokenId: string } | null> {
  const payload = verifyToken(token);
  if (!payload) return null;
  const row = await db
    .prepare(
      `SELECT s.token_id, s.expires_at,
              u.id, u.full_name, u.username, u.email, u.role, u.permissions, u.is_active
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token_id = ?`,
    )
    .get<{
      token_id: string;
      expires_at: number;
      id: number;
      full_name: string;
      username: string;
      email: string | null;
      role: Role;
      permissions: string;
      is_active: boolean;
    }>(payload.jti);

  if (!row) return null;
  if (Number(row.expires_at) <= Date.now()) {
    await db.prepare("DELETE FROM sessions WHERE token_id = ?").run(payload.jti);
    return null;
  }
  if (!row.is_active) return null;

  return {
    tokenId: row.token_id,
    user: {
      id: row.id,
      username: row.username,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
      permissions: parsePermissions(row.permissions),
      isActive: row.is_active,
    },
  };
}

export async function revokeToken(tokenId: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE token_id = ?").run(tokenId);
}

export async function revokeUserSessions(userId: number): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}
