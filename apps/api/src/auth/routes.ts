import { Router } from "express";
import { loginSchema, registerSchema } from "./schemas.js";
import { hashPassword, verifyPassword } from "./password.js";
import { User } from "./user.model.js";
import mongoose from "mongoose";
import { AppError } from "../errors.js";
import { createToken } from "./token.js";
import { createRequireAuth } from "./auth-middleware.js";

const DUMMY_HASH = await hashPassword("abcdefgh");

export type AuthOptions = { jwtSecret: string; secureCookie: boolean };

export function createAuthRouter(options: AuthOptions): Router {
  const authRouter = Router();

  const cookieOptions = {
    httpOnly: true,
    secure: options.secureCookie,
    sameSite: "strict",
  } as const;

  authRouter.post("/register", async (req, res) => {
    const input = registerSchema.parse(req.body);

    try {
      const user = await User.create({
        email: input.email,
        displayName: input.displayName,
        passwordHash: await hashPassword(input.password),
      });

      res.status(201).json({ id: user.id, email: user.email, displayName: user.displayName });
    } catch (err) {
      if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) {
        throw new AppError(409, "EMAIL_TAKEN", "this email is already registered");
      }
      throw err;
    }
  });

  authRouter.post("/login", async (req, res) => {
    const input = loginSchema.parse(req.body);

    const user = await User.findOne({ email: input.email });
    // Always verify something, so an unknown email takes as long as a wrong password.
    const passwordOk = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, input.password);

    if (!user || !passwordOk) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
    }

    const token = await createToken(user.id, options.jwtSecret);
    res.cookie("token", token, {
      ...cookieOptions,
      maxAge: 24 * 60 * 60 * 1000, // 1 day in ms, same as the token
    });
    res.status(200).json({ id: user.id, email: user.email, displayName: user.displayName });
  });

  authRouter.post("/logout", (req, res) => {
    res.clearCookie("token", cookieOptions);
    res.status(204).end();
  });

  authRouter.get("/me", createRequireAuth(options.jwtSecret), async (_req, res) => {
    const user = await User.findById(res.locals.userId);

    if (!user) {
      throw new AppError(401, "UNAUTHENTICATED", "user is not authenticated");
    }

    res.status(200).json({ id: user.id, email: user.email, displayName: user.displayName });
  });

  return authRouter;
}
