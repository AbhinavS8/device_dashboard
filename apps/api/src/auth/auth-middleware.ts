import type { RequestHandler } from "express";
import { verifyToken } from "./token.js";
import { AppError } from "../errors.js";

export function createRequireAuth(jwtSecret: string): RequestHandler {
  return async (req, res, next) => {
    const { token } = req.cookies as { token?: string };
    try {
      const { userId } = await verifyToken(token ?? "", jwtSecret);
      res.locals.userId = userId;
    } catch {
      throw new AppError(401, "UNAUTHENTICATED", "user is not authenticated");
    }
    next();
  };
}
