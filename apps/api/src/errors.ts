import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import type { ApiErrorBody } from "@dd/shared";

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    const body: ApiErrorBody = {
      error: { code: err.code, message: err.message, details: err.details },
    };
    res.status(err.status).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const body: ApiErrorBody = {
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request data",
        details: err.issues,
      },
    };
    res.status(400).json(body);
    return;
  }

  // return 400 instead of 500 in case invalid JSON
  if ((err as { type?: string }).type === "entity.parse.failed") {
    const body: ApiErrorBody = {
      error: {
        code: "INVALID_JSON",
        message: "Invalid JSON format in request body",
      },
    };
    res.status(400).json(body);
    return;
  }

  req.log.error({ err }, "unhandled error"); // full error stays in the server log only
  const body: ApiErrorBody = {
    error: { code: "INTERNAL_ERROR", message: "Internal server error" },
  };
  res.status(500).json(body);
};
