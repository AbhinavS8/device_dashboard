import type { RequestHandler } from "express";
import { verifyToken } from "./token.js";
import { AppError } from "../errors.js";

export function createRequireAuth(jwtSecret: string): RequestHandler {
  return async (req, res, next) => {
    const { token } = req.cookies as { token?: string };
    try {
      res.locals.userId = await verifyToken(token ?? "", jwtSecret);
    } catch {
      throw new AppError(401, "UNAUTHENTICATED", "user is not authenticated");
    }
    next();
  };
}
