import type { Request, Response, NextFunction } from "express";
import { attachAuth } from "./auth.js";

/**
 * Require an admin role claim in the JWT.
 * Applies attachAuth first so this middleware can stand alone.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  attachAuth(req, res, () => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    if (req.auth.role !== "admin") {
      res.status(403).json({ error: "Admin access required" });
      return;
    }
    next();
  });
}
