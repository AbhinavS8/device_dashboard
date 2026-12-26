import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import pino from "pino";
import request from "supertest";
import { createApp } from "../app.js";
import { User } from "./user.model.js";

const REGISTER = "/api/v1/auth/register";
const validUser = { email: "abhi@example.com", password: "password", displayName: "Abhi" };

const app = createApp(pino({ level: "silent" }), () => true);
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
