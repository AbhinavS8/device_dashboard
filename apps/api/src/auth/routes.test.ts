import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import pino from "pino";
import request from "supertest";
import { createApp } from "../app.js";
import { User } from "./user.model.js";

const REGISTER = "/api/v1/auth/register";
const LOGIN = "/api/v1/auth/login";
const LOGOUT = "/api/v1/auth/logout";
const ME = "/api/v1/auth/me";
const validUser = { email: "abhi@example.com", password: "password", displayName: "Abhi" };

const auth = { jwtSecret: "test-secret-that-is-at-least-32-characters", secureCookie: false };
// These tests never create a device, so the logins do nothing.
const deviceLogins = {
  createDeviceLogin: () => Promise.resolve(),
  replaceDevicePassword: () => Promise.resolve(),
  deleteDeviceLogin: () => Promise.resolve(),
};
const app = createApp(pino({ level: "silent" }), () => true, auth, deviceLogins);
let mongo: StartedMongoDBContainer;

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await User.init();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await User.deleteMany({});
});

describe("POST /auth/register", () => {
  it("returns 201 and the new user, without the password hash", async () => {
    const res = await request(app).post(REGISTER).send(validUser);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ email: "abhi@example.com", displayName: "Abhi" });
    expect(res.body).not.toHaveProperty("passwordHash");
  });

  it("returns 409 when the email is taken, even in different case", async () => {
    await request(app).post(REGISTER).send(validUser);
    const res = await request(app)
      .post(REGISTER)
      .send({ ...validUser, email: "ABHI@example.com" });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: "EMAIL_TAKEN" } });
  });

  it("returns 400 when the password is too short", async () => {
    const res = await request(app)
      .post(REGISTER)
      .send({ ...validUser, password: "short" });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });
});

describe("POST /auth/login", () => {
  beforeEach(async () => {
    await request(app).post(REGISTER).send(validUser);
  });

  it("returns 200 and the user when the password is right", async () => {
    const res = await request(app)
      .post(LOGIN)
      .send({ email: validUser.email, password: validUser.password });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: "abhi@example.com", displayName: "Abhi" });
    expect(res.body).not.toHaveProperty("passwordHash");
  });

  it("returns 401 when the password is wrong", async () => {
    const res = await request(app)
      .post(LOGIN)
      .send({ email: validUser.email, password: "wrong password" });

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: "INVALID_CREDENTIALS" } });
  });

  it("gives an unknown email the same response as a wrong password", async () => {
    const wrongPassword = await request(app)
      .post(LOGIN)
      .send({ email: validUser.email, password: "wrong password" });
    const unknownEmail = await request(app)
      .post(LOGIN)
      .send({ email: "nobody@example.com", password: "wrong password" });

    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it("returns 400 when the password is missing", async () => {
    const res = await request(app).post(LOGIN).send({ email: validUser.email });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });

  it("sets the token in an HttpOnly cookie", async () => {
    const res = await request(app)
      .post(LOGIN)
      .send({ email: validUser.email, password: validUser.password });
    const cookie = String(res.headers["set-cookie"]);

    expect(cookie).toMatch(/^token=eyJ/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
  });
});

describe("POST /auth/logout", () => {
  it("expires the token and returns 204", async () => {
    const res = await request(app).post(LOGOUT);

    expect(res.status).toBe(204);
    expect(String(res.headers["set-cookie"])).toContain("token=;");
  });
});

describe("GET /auth/me", () => {
  // An agent keeps cookies between requests, like a browser does.
  async function loggedInAgent() {
    const agent = request.agent(app);
    await agent.post(REGISTER).send(validUser);
    await agent.post(LOGIN).send({ email: validUser.email, password: validUser.password });
    return agent;
  }

  it("returns 200 and the logged-in user", async () => {
    const agent = await loggedInAgent();
    const res = await agent.get(ME);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: "abhi@example.com", displayName: "Abhi" });
    expect(res.body).not.toHaveProperty("passwordHash");
  });

  it("returns 401 without a cookie", async () => {
    const res = await request(app).get(ME);

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  });

  it("returns 401 for a made-up token", async () => {
    const res = await request(app).get(ME).set("Cookie", "token=abc");

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  });

  it("returns 401 after logging out", async () => {
    const agent = await loggedInAgent();
    await agent.post(LOGOUT);
    const res = await agent.get(ME);

    expect(res.status).toBe(401);
  });

  it("returns 401 when the account no longer exists", async () => {
    const agent = await loggedInAgent();
    await User.deleteMany({});
    const res = await agent.get(ME);

    expect(res.status).toBe(401);
  });
});
