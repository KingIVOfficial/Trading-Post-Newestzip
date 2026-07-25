import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

export interface AuthPayload {
  wallet: string;
  email?: string;
  sessionId?: string;
  role?: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPayload;
    }
  }
}

function getJwtSecret(): string {
  return (
    process.env.JWT_SECRET ??
    process.env.SESSION_SECRET ??
    "olderfall-dev-secret-change-in-prod"
  );
}

/**
 * Attaches `req.auth` if a valid Bearer token is present.
 * Does NOT reject requests without a token — use requireAuth for that.
 */
export function attachAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return next();
  }
  try {
    const token = header.slice(7);
    req.auth = jwt.verify(token, getJwtSecret()) as AuthPayload;
  } catch {
    // Invalid token — proceed unauthenticated
  }
  next();
}

/**
 * Rejects the request with 401 if no valid auth is attached.
 * Must be used after attachAuth.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  next();
}

export function signToken(payload: AuthPayload, expiresIn = "7d"): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn } as jwt.SignOptions);
}
