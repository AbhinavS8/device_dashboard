import express, { type Express } from "express";
import { errorHandler } from "./errors.js";
import { AppError } from "./errors.js";

export function createApp() {
  const app: Express = express();

  app.use(express.json());

  app.get("/health/live", (req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.use((req) => {
    throw new AppError(404, "NOT_FOUND", `Route ${req.method} ${req.path} not found`);
  });

  app.use(errorHandler);
  return app;
}
