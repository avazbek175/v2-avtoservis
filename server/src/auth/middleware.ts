import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Permission, Role } from "@avtoservis/shared";
import { ApiError } from "../lib/errors";
import { clearAuthCookie } from "./tokens";
import { readToken, resolveSession } from "./tokens";

type Resolver = (req: Request) => Promise<void>;

const resolve: Resolver = async (req) => {
  const token = readToken(req.headers as Record<string, unknown>, (req.cookies ?? {}) as Record<string, unknown>);
  req.user = undefined;
  req.tokenId = undefined;
  if (!token) return;
  const session = await resolveSession(token);
  if (!session) return;
  req.user = session.user;
  req.tokenId = session.tokenId;
};

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  resolve(req)
    .then(() => {
      if (!req.user) {
        clearAuthCookie(res);
        next(new ApiError(401, "Authentication required", "UNAUTHORIZED"));
        return;
      }
      next();
    })
    .catch(next);
}

/** Attaches the user when a valid session exists, but never rejects. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  resolve(req).then(() => next()).catch(next);
}

export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new ApiError(401, "Authentication required", "UNAUTHORIZED"));
      return;
    }
    if (roles.length && !roles.includes(req.user.role)) {
      next(new ApiError(403, "You do not have access to this resource", "FORBIDDEN"));
      return;
    }
    next();
  };
}

export function authorizePermission(scope: Permission): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new ApiError(401, "Authentication required", "UNAUTHORIZED"));
      return;
    }
    if (req.user.role === "super_admin") {
      next();
      return;
    }
    if (!req.user.permissions.includes(scope)) {
      next(new ApiError(403, "You do not have access to this module", "FORBIDDEN"));
      return;
    }
    next();
  };
}

export const requireSuperAdmin = authorize("super_admin");

export function isSuperAdmin(req: Request): boolean {
  return req.user?.role === "super_admin";
}
