import { describe, it, expect } from "vitest";
import request from "supertest";
import pino from "pino";
import { createApp } from "./app.js";

const logger = pino({ level: "silent" });

describe("createApp", () => {
  it("checks if server is up", async () => {
    //make request to health and it should return 200 ok
    const res = await request(createApp(logger)).get("/health/live");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("returns 404 if a route is unknown", async () => {
    //checks if status is 404 for an unknown route
    const res = await request(createApp(logger)).get("/routeofdoom");

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("returns 400 if a request body has invalid JSON", async () => {
    const res = await request(createApp(logger))
      .post("/someroute")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: "INVALID_JSON" } });
  });
});
