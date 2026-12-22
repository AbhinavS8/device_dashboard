import pino from "pino";
import type { Config } from "./config.js";

export function createLogger(level: Config["LOG_LEVEL"]) {
  return pino({
    level,
    redact: ["req.headers.authorization", "req.headers.cookie", 'res.headers["set-cookie"]'],
  });
}
