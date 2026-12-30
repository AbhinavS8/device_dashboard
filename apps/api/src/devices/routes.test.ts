import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import pino from "pino";
import request from "supertest";
import { createApp } from "../app.js";
import type { DeviceLogins } from "../broker/broker-admin.js";
import { User } from "../auth/user.model.js";
import { Reading } from "../telemetry/reading.model.js";
import { Device } from "./device.model.js";

const DEVICES = "/api/v1/devices";

const auth = { jwtSecret: "test-secret-that-is-at-least-32-characters", secureCookie: false };
// Stands in for the broker, so these tests can see what was asked of it and make it fail.
const deviceLogins = {
  createDeviceLogin: vi.fn<DeviceLogins["createDeviceLogin"]>(),
  deleteDeviceLogin: vi.fn<DeviceLogins["deleteDeviceLogin"]>(),
  replaceDevicePassword: vi.fn<DeviceLogins["replaceDevicePassword"]>(),
};
const app = createApp(pino({ level: "silent" }), () => true, auth, deviceLogins);
let mongo: StartedMongoDBContainer;

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await User.init();
  await Device.init();
  await Reading.init();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  deviceLogins.createDeviceLogin.mockReset().mockResolvedValue();
  deviceLogins.replaceDevicePassword.mockReset().mockResolvedValue();
  deviceLogins.deleteDeviceLogin.mockReset().mockResolvedValue();
  await User.deleteMany({});
  await Device.deleteMany({});
  await Reading.deleteMany({});
});

// Registers and logs in a user. The agent keeps their cookie, like a browser does.
async function loggedInAgent(email: string) {
  const agent = request.agent(app);
  const password = "password";
  await agent.post("/api/v1/auth/register").send({ email, password, displayName: "Test user" });
  await agent.post("/api/v1/auth/login").send({ email, password });
  return agent;
}

// Creates a device and returns its own address, such as /api/v1/devices/abc123.
async function createDevice(agent: ReturnType<typeof request.agent>, body: object) {
  const res = await agent.post(DEVICES).send(body);
  return `${DEVICES}/${(res.body as { id: string }).id}`;
}

// Saves one reading for the device at this address.
async function addReading(url: string) {
  const deviceId = url.split("/").at(-1);
  const now = new Date();
  await Reading.create({ ts: now, temperature: 22.5, meta: { deviceId }, receivedAt: now });
  return deviceId;
}

// The names in a list response, in the order they came back.
function names(res: { body: unknown }) {
  return (res.body as { data: { name: string }[] }).data.map((device) => device.name);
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
      online: false,
      credentials: {
        username: expect.any(String) as string,
        password: expect.any(String) as string,
      },
    });
    expect(names(list)).toEqual(["Kitchen"]);
  });

  it("creates a broker login with the same ID and password that the user gets", async () => {
    const agent = await loggedInAgent("a@example.com");

    const res = await agent.post(DEVICES).send({ name: "Kitchen" });

    const { id, credentials } = res.body as {
      id: string;
      credentials: { username: string; password: string };
    };
    expect(credentials.username).toBe(id);
    expect(credentials.password.length).toBeGreaterThanOrEqual(32);
    expect(deviceLogins.createDeviceLogin).toHaveBeenCalledExactlyOnceWith(
      id,
      credentials.password,
    );
  });

  it("never shows the password again", async () => {
    const agent = await loggedInAgent("a@example.com");
    const url = await createDevice(agent, { name: "Kitchen" });

    const list = await agent.get(DEVICES);
    const one = await agent.get(url);

    expect(JSON.stringify([list.body, one.body])).not.toContain("credentials");
  });

  it("returns 503 when the login can't be created, and removes only the new device", async () => {
    const agent = await loggedInAgent("a@example.com");
    await agent.post(DEVICES).send({ name: "Bedroom" });
    deviceLogins.createDeviceLogin.mockRejectedValueOnce(new Error("broker is not connected"));

    const res = await agent.post(DEVICES).send({ name: "Kitchen" });
    const list = await agent.get(DEVICES);

    expect(res.status).toBe(503);
    expect(names(list)).toEqual(["Bedroom"]);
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
    expect(res.body).toMatchObject({ data: [] });
  });
});

describe("GET /devices, pages", () => {
  // Created out of order on purpose, so the tests also prove the list is sorted.
  async function agentWithFiveDevices() {
    const agent = await loggedInAgent("a@example.com");
    for (const name of ["D", "B", "E", "A", "C"]) {
      await createDevice(agent, { name });
    }
    return agent;
  }

  it("returns everything on page 1 when no page is asked for", async () => {
    const agent = await agentWithFiveDevices();

    const res = await agent.get(DEVICES);

    expect(names(res)).toEqual(["A", "B", "C", "D", "E"]);
    expect(res.body).toMatchObject({ pagination: { page: 1, limit: 20, total: 5 } });
  });

  it("returns the right devices for page 2", async () => {
    const agent = await agentWithFiveDevices();

    const res = await agent.get(DEVICES).query({ page: 2, limit: 2 });

    expect(names(res)).toEqual(["C", "D"]);
    expect(res.body).toMatchObject({ pagination: { page: 2, limit: 2, total: 5 } });
  });

  it("returns an empty list and the real total for a page past the end", async () => {
    const agent = await agentWithFiveDevices();

    const res = await agent.get(DEVICES).query({ page: 99 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ data: [], pagination: { total: 5 } });
  });

  // Runs once per entry, and each one is reported as its own test.
  it.each(["page=0", "page=1.5", "page=abc", "limit=0", "limit=101"])(
    "returns 400 for ?%s",
    async (query) => {
      const agent = await loggedInAgent("a@example.com");

      const res = await agent.get(`${DEVICES}?${query}`);

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    },
  );
});

describe("GET /devices, search", () => {
  it("finds names that contain the text, in upper or lower case", async () => {
    const agent = await loggedInAgent("a@example.com");
    await createDevice(agent, { name: "Kitchen" });
    await createDevice(agent, { name: "Old kit" });
    await createDevice(agent, { name: "Bedroom" });

    const res = await agent.get(DEVICES).query({ search: "KIT" });

    expect(names(res)).toEqual(["Kitchen", "Old kit"]);
    expect(res.body).toMatchObject({ pagination: { total: 2 } });
  });

  it("treats special characters as ordinary text", async () => {
    const agent = await loggedInAgent("a@example.com");
    await createDevice(agent, { name: "a.b" });
    await createDevice(agent, { name: "axb" });

    const res = await agent.get(DEVICES).query({ search: "a.b" });

    expect(names(res)).toEqual(["a.b"]);
  });

  it("never finds another user's devices", async () => {
    const userA = await loggedInAgent("a@example.com");
    const userB = await loggedInAgent("b@example.com");
    await createDevice(userA, { name: "Kitchen" });

    const res = await userB.get(DEVICES).query({ search: "Kitchen" });

    expect(res.body).toMatchObject({ data: [], pagination: { total: 0 } });
  });

  it("returns 400 when the text is longer than 50 characters", async () => {
    const agent = await loggedInAgent("a@example.com");

    const res = await agent.get(DEVICES).query({ search: "x".repeat(51) });

    expect(res.status).toBe(400);
  });
});

describe("GET /devices/:id", () => {
  it("returns 200 and the device", async () => {
    const agent = await loggedInAgent("a@example.com");
    const url = await createDevice(agent, { name: "Kitchen" });

    const res = await agent.get(url);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Kitchen", location: null });
  });

  it("returns 404 for a malformed ID", async () => {
    const agent = await loggedInAgent("a@example.com");

    const res = await agent.get(`${DEVICES}/abc`);

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: "DEVICE_NOT_FOUND" } });
  });
});

describe("PATCH /devices/:id", () => {
  it("changes only the fields that were sent", async () => {
    const agent = await loggedInAgent("a@example.com");
    const url = await createDevice(agent, { name: "Kitchen", location: "Ground floor" });

    const res = await agent.patch(url).send({ name: "Pantry" });
    const saved = await agent.get(url);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Pantry", location: "Ground floor" });
    expect(saved.body).toEqual(res.body);
  });

  it("returns 409 when another of the user's devices has that name", async () => {
    const agent = await loggedInAgent("a@example.com");
    await createDevice(agent, { name: "Kitchen" });
    const url = await createDevice(agent, { name: "Bedroom" });

    const res = await agent.patch(url).send({ name: "Kitchen" });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: { code: "DEVICE_NAME_TAKEN" } });
  });

  it("returns 400 when the name is only spaces", async () => {
    const agent = await loggedInAgent("a@example.com");
    const url = await createDevice(agent, { name: "Kitchen" });

    const res = await agent.patch(url).send({ name: "   " });

    expect(res.status).toBe(400);
  });
});

describe("DELETE /devices/:id", () => {
  it("returns 204, and the device is gone afterwards", async () => {
    const agent = await loggedInAgent("a@example.com");
    const url = await createDevice(agent, { name: "Kitchen" });

    const res = await agent.delete(url);
    const afterwards = await agent.get(url);

    expect(res.status).toBe(204);
    expect(afterwards.status).toBe(404);
  });

  it("deletes the device's broker login", async () => {
    const agent = await loggedInAgent("a@example.com");
    const url = await createDevice(agent, { name: "Kitchen" });

    await agent.delete(url);

    expect(deviceLogins.deleteDeviceLogin).toHaveBeenCalledExactlyOnceWith(url.split("/").at(-1));
  });

  it("still returns 204 when the login can't be deleted", async () => {
    const agent = await loggedInAgent("a@example.com");
    const url = await createDevice(agent, { name: "Kitchen" });
    deviceLogins.deleteDeviceLogin.mockRejectedValueOnce(new Error("broker is not connected"));

    const res = await agent.delete(url);

    expect(res.status).toBe(204);
    expect(await Device.countDocuments()).toBe(0);
  });

  it("deletes that device's readings, and keeps the readings of other devices", async () => {
    const agent = await loggedInAgent("a@example.com");
    const kitchen = await createDevice(agent, { name: "Kitchen" });
    const bedroom = await createDevice(agent, { name: "Bedroom" });
    await addReading(kitchen);
    const bedroomId = await addReading(bedroom);

    await agent.delete(kitchen);

    const left = await Reading.find();
    expect(left.map((reading) => reading.meta?.deviceId.toString())).toEqual([bedroomId]);
  });

  it("keeps the readings when another user tries to delete the device", async () => {
    const userA = await loggedInAgent("a@example.com");
    const userB = await loggedInAgent("b@example.com");
    const url = await createDevice(userA, { name: "Kitchen" });
    await addReading(url);

    await userB.delete(url);

    expect(await Reading.countDocuments()).toBe(1);
    expect(deviceLogins.deleteDeviceLogin).not.toHaveBeenCalled();
  });
});

describe("another user's device", () => {
  it("returns 404 for viewing, renaming and deleting, and leaves the device unchanged", async () => {
    const userA = await loggedInAgent("a@example.com");
    const userB = await loggedInAgent("b@example.com");

    const url = await createDevice(userA, { name: "Kitchen" });
    const res1 = await userB.get(url);
    const res2 = await userB.patch(url).send({ name: "Hacked" });
    const res3 = await userB.delete(url);

    expect(res1.status).toBe(404);
    expect(res2.status).toBe(404);
    expect(res3.status).toBe(404);

    const stillThere = await userA.get(url);
    expect(stillThere.body).toMatchObject({ name: "Kitchen" });
  });
});

describe("online and offline", () => {
  // Creates one online device, one that stopped sending, and one that never sent anything.
  async function agentWithDevices() {
    const agent = await loggedInAgent("a@example.com");
    for (const name of ["Kitchen", "Bedroom", "Garage"]) {
      await agent.post(DEVICES).send({ name });
    }
    const secondsAgo = (seconds: number) => new Date(Date.now() - seconds * 1000);
    await Device.updateOne({ name: "Kitchen" }, { lastSeenAt: secondsAgo(30) });
    await Device.updateOne({ name: "Bedroom" }, { lastSeenAt: secondsAgo(90) });
    return agent;
  }

  it("shows whether each device is online", async () => {
    const agent = await agentWithDevices();

    const res = await agent.get(DEVICES);

    expect(res.body).toMatchObject({
      data: [
        { name: "Bedroom", online: false },
        { name: "Garage", online: false },
        { name: "Kitchen", online: true },
      ],
    });
  });

  it("lists only online devices", async () => {
    const agent = await agentWithDevices();

    const res = await agent.get(`${DEVICES}?status=online`);

    expect(names(res)).toEqual(["Kitchen"]);
    expect(res.body).toMatchObject({ pagination: { total: 1 } });
  });

  it("lists offline devices, including ones that never sent anything", async () => {
    const agent = await agentWithDevices();

    const res = await agent.get(`${DEVICES}?status=offline`);

    expect(names(res)).toEqual(["Bedroom", "Garage"]);
  });

  it("returns 400 for an unknown status", async () => {
    const agent = await loggedInAgent("a@example.com");

    const res = await agent.get(`${DEVICES}?status=broken`);

    expect(res.status).toBe(400);
  });
});

describe("POST /devices/:id/credentials/rotate", () => {
  it("returns 200 with a new password, and gives the same one to the broker", async () => {
    const agent = await loggedInAgent("a@example.com");
    const created = await agent.post(DEVICES).send({ name: "Kitchen" });
    const old = created.body as { id: string; credentials: { password: string } };

    const res = await agent.post(`${DEVICES}/${old.id}/credentials/rotate`);

    expect(res.status).toBe(200);
    const { credentials } = res.body as { credentials: { username: string; password: string } };
    expect(credentials.username).toBe(old.id);
    expect(credentials.password).not.toBe(old.credentials.password);
    expect(deviceLogins.replaceDevicePassword).toHaveBeenCalledExactlyOnceWith(
      old.id,
      credentials.password,
    );
  });

  it("returns 404 for another user's device, and leaves its password alone", async () => {
    const userA = await loggedInAgent("a@example.com");
    const userB = await loggedInAgent("b@example.com");
    const url = await createDevice(userA, { name: "Kitchen" });

    const res = await userB.post(`${url}/credentials/rotate`);

    expect(res.status).toBe(404);
    expect(deviceLogins.replaceDevicePassword).not.toHaveBeenCalled();
  });

  it("returns 503 when the broker fails, and keeps the device", async () => {
    const agent = await loggedInAgent("a@example.com");
    const url = await createDevice(agent, { name: "Kitchen" });
    deviceLogins.replaceDevicePassword.mockRejectedValueOnce(new Error("broker is not connected"));

    const res = await agent.post(`${url}/credentials/rotate`);

    expect(res.status).toBe(503);
    expect((await agent.get(url)).status).toBe(200);
  });
});
