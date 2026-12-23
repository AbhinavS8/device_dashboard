import { describe, it, expect } from "vitest";
import { loadConfig } from "./config.js"; // note the .js, required by NodeNext

const MONGO_URI = "mongodb://127.0.0.1:27017/test";

describe("loadConfig", () => {
  it("returns defaults for optional variables", () => {
    const env = { MONGO_URI };
    const config = loadConfig(env);
    expect(config).toEqual({ NODE_ENV: "development", PORT: 3000, LOG_LEVEL: "info", MONGO_URI });
  });

  it("throws error when invalid variable is used", () => {
    const env = { NODE_ENV: "greenfn" };
    expect(() => loadConfig(env)).toThrow(/NODE_ENV/);
  });

  it("loads variables when provided in env", () => {
    const env = { NODE_ENV: "production", PORT: "5000", LOG_LEVEL: "trace", MONGO_URI };
    const config = loadConfig(env);
    expect(config).toEqual({ NODE_ENV: "production", PORT: 5000, LOG_LEVEL: "trace", MONGO_URI });
  });

  it("mentions both invalid variables when multiple are wrong", () => {
    const env = { NODE_ENV: "greenfn", PORT: "-1" };
    expect(() => loadConfig(env)).toThrow(/NODE_ENV/);
    expect(() => loadConfig(env)).toThrow(/PORT/);
  });

  it("drops unknown keys when passed in", () => {
    const env = { HOME: "home/", MONGO_URI };

    expect(loadConfig(env)).not.toHaveProperty("HOME");
  });
});
