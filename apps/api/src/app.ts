import express, { type Express } from "express";
import { AppError, errorHandler } from "./errors.js";
import { pinoHttp } from "pino-http";
import type { Logger } from "pino";
import { createAuthRouter, type AuthOptions } from "./auth/routes.js";
import cookieParser from "cookie-parser";
import { createDevicesRouter } from "./devices/routes.js";
import type { DeviceLogins } from "./broker/broker-admin.js";

export function createApp(
  logger: Logger,
  isReady: () => boolean,
  auth: AuthOptions,
  deviceLogins: DeviceLogins,
) {
  const app: Express = express();

  // First, so every request has req.log, even one whose body fails to parse.
  app.use(pinoHttp({ logger }));
  app.use(express.json());

  // for auth
  app.use(cookieParser());

  app.get("/health/live", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.get("/health/ready", (_req, res) => {
    if (!isReady()) {
      throw new AppError(503, "NOT_READY", "Service is not ready");
    }
    res.status(200).json({ status: "ok" });
  });

  app.use("/api/v1/auth", createAuthRouter(auth));
  app.use("/api/v1/devices", createDevicesRouter(auth.jwtSecret, deviceLogins));

  app.use((req) => {
    throw new AppError(404, "NOT_FOUND", `Route ${req.method} ${req.path} not found`);
  });

  app.use(errorHandler);
  return app;
}
