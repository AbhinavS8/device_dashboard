import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import { pino } from "pino";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { io as connectClient, type Socket } from "socket.io-client";
import { createToken } from "../auth/token.js";
import { Device } from "../devices/device.model.js";
import { createSocketServer, deviceRoom, sendStatus } from "./socket-server.js";

const SECRET = "test-secret-that-is-at-least-32-characters";
const OTHER_SECRET = "a-different-secret-of-at-least-32-characters";
const DAY_MS = 24 * 60 * 60 * 1000;

const logger = pino({ level: "silent" });

let mongo: StartedMongoDBContainer;
let httpServer: HttpServer;
let io: ReturnType<typeof createSocketServer>;
let clients: Socket[];

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  clients = [];
  httpServer = createServer();
  io = createSocketServer(httpServer, SECRET, logger);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  clients.forEach((client) => client.disconnect());
  await io.close(); // also closes the HTTP server
});

function connect(cookie?: string) {
  const { port } = httpServer.address() as AddressInfo;
  const client = connectClient(`http://localhost:${port}`, {
    extraHeaders: cookie ? { cookie } : {},
    forceNew: true,
    reconnection: false,
  });
  clients.push(client);
  return client;
}

// Waits for one event and gives back its first argument.
function next(client: Socket, event: string) {
  return new Promise<unknown>((resolve) => client.once(event, resolve));
}

// A token made almost a day ago, so it runs out one to two seconds from now.
async function createExpiringToken() {
  vi.useFakeTimers({ now: Date.now() - DAY_MS + 2000, toFake: ["Date"] });
  const token = await createToken("user-123", SECRET);
  vi.useRealTimers();
  return token;
}

describe("connecting", () => {
  it("lets a logged-in user in and remembers who they are", async () => {
    const client = connect(`theme=dark; token=${await createToken("user-123", SECRET)}`);
    await next(client, "connect");

    const [socket] = await io.fetchSockets();
    expect(socket?.data.userId).toBe("user-123");
  });

  it("refuses a connection without a cookie", async () => {
    const error = await next(connect(), "connect_error");

    expect(error).toMatchObject({ message: "UNAUTHENTICATED" });
  });

  it("refuses a token signed with a different secret", async () => {
    const token = await createToken("user-123", OTHER_SECRET);
    const error = await next(connect(`token=${token}`), "connect_error");

    expect(error).toMatchObject({ message: "UNAUTHENTICATED" });
  });
});

describe("staying connected", () => {
  it("keeps the socket open while the token is valid", async () => {
    const client = connect(`token=${await createToken("user-123", SECRET)}`);
    await next(client, "connect");

    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(client.connected).toBe(true);
  });

  it("closes the socket when the token expires", async () => {
    const client = connect(`token=${await createExpiringToken()}`);
    await next(client, "connect");
    const connectedAt = Date.now();

    expect(await next(client, "disconnect")).toBe("io server disconnect");
    expect(Date.now() - connectedAt).toBeGreaterThan(500);
  });
});

describe("watching a device", () => {
  const me = new mongoose.Types.ObjectId();
  const someoneElse = new mongoose.Types.ObjectId();
  const notFound = { ok: false, error: "DEVICE_NOT_FOUND" };

  let client: Socket;
  let myDeviceId: string;

  beforeEach(async () => {
    await Device.deleteMany({});
    const device = await Device.create({ ownerId: me, name: "Kitchen" });
    myDeviceId = device.id;

    client = connect(`token=${await createToken(me.toString(), SECRET)}`);
    await next(client, "connect");
  });

  const watch = (payload: unknown) =>
    client.timeout(2000).emitWithAck("device:watch", payload) as Promise<unknown>;

  // How many sockets would receive a reading from this device.
  const watchers = async (deviceId: string) =>
    (await io.in(deviceRoom(deviceId)).fetchSockets()).length;

  it("adds the socket to the room of a device the user owns", async () => {
    expect(await watchers(myDeviceId)).toBe(0);

    expect(await watch({ deviceId: myDeviceId })).toEqual({ ok: true });

    expect(await watchers(myDeviceId)).toBe(1);
  });

  it("uses the same room when the ID is sent in capitals", async () => {
    await watch({ deviceId: myDeviceId.toUpperCase() });

    expect(await watchers(myDeviceId)).toBe(1);
  });

  it("gives the same answer for another user's device and one that doesn't exist", async () => {
    const theirs = await Device.create({ ownerId: someoneElse, name: "Garage" });

    expect(await watch({ deviceId: theirs.id })).toEqual(notFound);
    expect(await watch({ deviceId: new mongoose.Types.ObjectId().toString() })).toEqual(notFound);
    expect(await watchers(theirs.id)).toBe(0);
  });

  it.each([undefined, null, "text", {}, { deviceId: "not-an-id" }, { deviceId: { $ne: null } }])(
    "refuses a malformed payload: %j",
    async (payload) => {
      expect(await watch(payload)).toEqual(notFound);
    },
  );

  it("answers and keeps running when the database fails", async () => {
    vi.spyOn(Device, "findOne").mockImplementationOnce(() => {
      throw new Error("database is down");
    });

    expect(await watch({ deviceId: myDeviceId })).toEqual({ ok: false, error: "INTERNAL_ERROR" });
    expect(await watch({ deviceId: myDeviceId })).toEqual({ ok: true });
  });

  it("survives a missing callback, or text in its place", async () => {
    client.emit("device:watch", { deviceId: myDeviceId });
    client.emit("device:watch", { deviceId: myDeviceId }, "not a function");

    expect(await watch({ deviceId: myDeviceId })).toEqual({ ok: true });
  });

  it("sends a status change only to the sockets watching that device", async () => {
    const received: unknown[] = [];
    client.on("device:status", (status) => received.push(status));
    await watch({ deviceId: myDeviceId });

    sendStatus(io, new mongoose.Types.ObjectId().toString(), true);
    sendStatus(io, myDeviceId, false);

    // Events arrive in order, so the first one would be here too if it had been sent to this socket.
    await vi.waitFor(() => expect(received).toEqual([{ deviceId: myDeviceId, online: false }]));
  });

  it("leaves the room on unwatch", async () => {
    await watch({ deviceId: myDeviceId });

    client.emit("device:unwatch", { deviceId: myDeviceId });

    await vi.waitFor(async () => expect(await watchers(myDeviceId)).toBe(0));
  });
});
