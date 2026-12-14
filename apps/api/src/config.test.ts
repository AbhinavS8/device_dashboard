import { describe, it, expect } from "vitest";
import { loadConfig } from "./config.js"; // note the .js, required by NodeNext

describe("loadConfig", () => {
  it("returns default when no env variables", () => {
    const env = {};
    const config = loadConfig(env);
    expect(config).toEqual({ NODE_ENV: "development", PORT: 3000, LOG_LEVEL: "info" });
  });

  it("throws error when invalid variable is used", () => {
    const env = { NODE_ENV: "greenfn" };
    expect(() => loadConfig(env)).toThrow(/NODE_ENV/);
  });

  it("loads variables when provided in env", () => {
    const env = { NODE_ENV: "production", PORT: "5000", LOG_LEVEL: "trace" };
    const config = loadConfig(env);
    expect(config).toEqual({ NODE_ENV: "production", PORT: 5000, LOG_LEVEL: "trace" });
  });

  it("mentions both invalid variables when multiple are wrong", () => {
    const env = { NODE_ENV: "greenfn", PORT: "-1" };
    expect(() => loadConfig(env)).toThrow(/NODE_ENV/);
    expect(() => loadConfig(env)).toThrow(/PORT/);
  });

  it("drops unknown keys when passed in", () => {
    const env = { HOME: "home/" };

    expect(loadConfig(env)).not.toHaveProperty("HOME");
  });
});
