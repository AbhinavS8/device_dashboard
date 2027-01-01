import { afterEach, describe, expect, it, vi } from "vitest";
import { createToken, verifyToken } from "./token.js";

const SECRET = "test-secret-that-is-at-least-32-characters";
const OTHER_SECRET = "a-different-secret-of-at-least-32-characters";

describe("tokens", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives back the user ID it was created with", async () => {
    const token = await createToken("user-123", SECRET);

    expect(await verifyToken(token, SECRET)).toMatchObject({ userId: "user-123" });
  });

  it("says when the token expires, in milliseconds", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z"), toFake: ["Date"] });
    const token = await createToken("user-123", SECRET);

    const { expiresAt } = await verifyToken(token, SECRET);

    expect(new Date(expiresAt)).toEqual(new Date("2026-01-02T00:00:00Z"));
  });

  it("rejects a token signed with a different secret", async () => {
    const token = await createToken("user-123", OTHER_SECRET);

    await expect(verifyToken(token, SECRET)).rejects.toThrow("signature");
  });

  it("rejects a token after it expires", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z"), toFake: ["Date"] });
    const token = await createToken("user-123", SECRET);

    vi.setSystemTime(new Date("2026-01-02T00:00:01Z")); // one second past the 1 day limit

    await expect(verifyToken(token, SECRET)).rejects.toThrow("exp");
  });
});
