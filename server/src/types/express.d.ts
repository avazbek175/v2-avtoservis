import type { SessionUser } from "../auth/tokens";

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
      tokenId?: string;
    }
  }
}

export {};
