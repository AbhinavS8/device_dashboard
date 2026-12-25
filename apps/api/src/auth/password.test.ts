import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "./password.js";

const PASSWORD = "correct horse battery";

describe("password hashing", () => {
  it("accepts the right password", async () => {
    const hash = await hashPassword(PASSWORD);

    expect(await verifyPassword(hash, PASSWORD)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hash = await hashPassword(PASSWORD);

    expect(await verifyPassword(hash,"wrong password")).toBe(false);
  });

  it("gives a different hash each time, because of the salt", async () => {
    const first = await hashPassword(PASSWORD);
    const second = await hashPassword(PASSWORD);

    expect(first).not.toBe(second);
  });
});
