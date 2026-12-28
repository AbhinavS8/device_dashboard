import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import pino from "pino";
import request from "supertest";
import { createApp } from "../app.js";
import { User } from "../auth/user.model.js";
import { Device } from "./device.model.js";

const DEVICES = "/api/v1/devices";

const auth = { jwtSecret: "test-secret-that-is-at-least-32-characters", secureCookie: false };
const app = createApp(pino({ level: "silent" }), () => true, auth);
let mongo: StartedMongoDBContainer;

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await User.init();
  await Device.init();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
  await Device.deleteMany({});
});

// Registers and logs in a user. The agent keeps their cookie, like a browser does.
async function loggedInAgent(email: string) {
  const agent = request.agent(app);
  const password = "password";
  await agent.post("/api/v1/auth/register").send({ email, password, displayName: "Test user" });
  await agent.post("/api/v1/auth/login").send({ email, password });
  return agent;
}

describe("login guard", () => {
  it("returns 401 for listing without a cookie", async () => {
    const res = await request(app).get(DEVICES);

    expect(res.status).toBe(401);
  });

  it("returns 401 for creating without a cookie, and saves nothing", async () => {
    const res = await request(app).post(DEVICES).send({ name: "Kitchen" });

    expect(res.status).toBe(401);
    expect(await Device.countDocuments()).toBe(0);
  });
});

describe("POST /devices", () => {
  it("returns 201, and the device then shows up in the list", async () => {
    const agent = await loggedInAgent("a@example.com");

    const created = await agent.post(DEVICES).send({ name: "Kitchen", location: "Ground floor" });
    const list = await agent.get(DEVICES);

    expect(created.status).toBe(201);
    // toEqual is exact, so an extra field such as ownerId would fail here.
    expect(created.body).toEqual({
      id: expect.any(String) as string,
      name: "Kitchen",
      location: "Ground floor",
      lastSeenAt: null,
    });
    expect(list.body).toEqual({ data: [created.body] });
  });

  it("returns 409 when the user already has a device with that name", async () => {
    const agent = await loggedInAgent("a@example.com");
    await agent.post(DEVICES).send({ name: "Kitchen" });

    const res = await agent.post(DEVICES).send({ name: "Kitchen" });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: "DEVICE_NAME_TAKEN" } });
  });

  it("returns 400 when the name is only spaces", async () => {
    const agent = await loggedInAgent("a@example.com");

    const res = await agent.post(DEVICES).send({ name: "   " });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });

  it("ignores an ownerId in the request", async () => {
    const agent = await loggedInAgent("a@example.com");
    const someoneElse = new mongoose.Types.ObjectId().toString();

    await agent.post(DEVICES).send({ name: "Kitchen", ownerId: someoneElse });

    const list = await agent.get(DEVICES);
    expect(list.body).toMatchObject({ data: [{ name: "Kitchen" }] });
    expect(await Device.countDocuments({ ownerId: someoneElse })).toBe(0);
  });
});

describe("GET /devices", () => {
  it("never shows another user's devices", async () => {
    const userA = await loggedInAgent("a@example.com");
    const userB = await loggedInAgent("b@example.com");
    await userA.post(DEVICES).send({ name: "Kitchen" });

    const res = await userB.get(DEVICES);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [] });
  });
});
