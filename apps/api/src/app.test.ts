import { describe, it, expect } from "vitest";
import request from "supertest";
import pino from "pino";
import { createApp } from "./app.js";

const logger = pino({ level: "silent" });
const auth = { jwtSecret: "test-secret-that-is-at-least-32-characters", secureCookie: false };
// These tests never create a device, so the logins do nothing.
const deviceLogins = {
  createDeviceLogin: () => Promise.resolve(),
  replaceDevicePassword: () => Promise.resolve(),
  deleteDeviceLogin: () => Promise.resolve(),
};

describe("createApp", () => {
  it("checks if server is up", async () => {
    //make request to health and it should return 200 ok
    const res = await request(createApp(logger, () => true, auth, deviceLogins)).get(
      "/health/live",
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("returns 404 if a route is unknown", async () => {
    //checks if status is 404 for an unknown route
    const res = await request(createApp(logger, () => true, auth, deviceLogins)).get(
      "/routeofdoom",
    );

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("returns 400 if a request body has invalid JSON", async () => {
    const res = await request(createApp(logger, () => true, auth, deviceLogins))
      .post("/someroute")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: "INVALID_JSON" } });
  });
  it("returns 200 ok when the database is up", async () => {
    const res = await request(createApp(logger, () => true, auth, deviceLogins)).get(
      "/health/ready",
    );

    expect(res.status).toBe(200);
  });

  it("returns 503 error when database is down", async () => {
    const res = await request(createApp(logger, () => false, auth, deviceLogins)).get(
      "/health/ready",
    );

    expect(res.status).toBe(503);
  });
});
