import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import mqtt, { type MqttClient } from "mqtt";
import { pino } from "pino";
import { io as connectClient, type Socket } from "socket.io-client";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createToken } from "../auth/token.js";
import { createBrokerAdmin } from "../broker/broker-admin.js";
import { Device } from "../devices/device.model.js";
import { startIngest } from "../ingest/mqtt-client.js";
import { Reading } from "../telemetry/reading.model.js";
import { createSocketServer, sendReading } from "./socket-server.js";

// Follows a reading the whole way: device -> broker -> API -> browser.

const ADMIN_PASSWORD = "admin-password";
const DEVICE_PASSWORD = "device-password";
const SECRET = "test-secret-that-is-at-least-32-characters";
const BROKER_CONFIG = path.resolve(import.meta.dirname, "../../../../mosquitto/mosquitto.conf");
const ts = "2026-12-29T07:00:00Z";

const logger = pino({ level: "silent" });
const ownerId = new mongoose.Types.ObjectId();
const kitchenId = new mongoose.Types.ObjectId().toString();
const bedroomId = new mongoose.Types.ObjectId().toString();

let mongo: StartedMongoDBContainer;
let broker: StartedTestContainer;
let httpServer: HttpServer;
let io: ReturnType<typeof createSocketServer>;
let ingest: MqttClient;
let kitchen: MqttClient;
let bedroom: MqttClient;
const browsers: Socket[] = [];

beforeAll(async () => {
  [mongo, broker] = await Promise.all([
    new MongoDBContainer("mongo:8").start(),
    new GenericContainer("eclipse-mosquitto:2.1-alpine")
      .withCopyFilesToContainer([
        { source: BROKER_CONFIG, target: "/mosquitto/config/mosquitto.conf" },
      ])
      .withEnvironment({ MOSQUITTO_DYNSEC_PASSWORD: ADMIN_PASSWORD })
      .withExposedPorts(1883)
      .withWaitStrategy(Wait.forLogMessage(/mosquitto version .* running/))
      .start(),
  ]);
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await Reading.init();
  await Device.create({ _id: kitchenId, ownerId, name: "Kitchen" });
  await Device.create({ _id: bedroomId, ownerId, name: "Bedroom" });

  const url = `mqtt://${broker.getHost()}:${broker.getMappedPort(1883)}`;
  const brokerAdmin = await createBrokerAdmin(url, ADMIN_PASSWORD, logger);
  await brokerAdmin.setUpRoles();
  await brokerAdmin.createDeviceLogin(kitchenId, DEVICE_PASSWORD);
  await brokerAdmin.createDeviceLogin(bedroomId, DEVICE_PASSWORD);

  httpServer = createServer();
  io = createSocketServer(httpServer, SECRET, logger);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));

  // The same connection that index.ts makes.
  ingest = startIngest(url, ADMIN_PASSWORD, logger, (reading) => sendReading(io, reading));
  kitchen = await mqtt.connectAsync(url, { username: kitchenId, password: DEVICE_PASSWORD });
  bedroom = await mqtt.connectAsync(url, { username: bedroomId, password: DEVICE_PASSWORD });

  // Messages sent before the API has subscribed are lost. Keep sending until one lands.
  await vi.waitFor(
    async () => {
      await publish(kitchen, kitchenId, 0);
      expect(await Reading.countDocuments()).toBeGreaterThan(0);
    },
    { timeout: 10_000, interval: 100 },
  );
}, 120_000);

afterAll(async () => {
  browsers.forEach((browser) => browser.disconnect());
  await io.close();
  await Promise.all([ingest.endAsync(), kitchen.endAsync(), bedroom.endAsync()]);
  await mongoose.disconnect();
  await Promise.all([mongo.stop(), broker.stop()]);
});

function publish(device: MqttClient, deviceId: string, temperature: number) {
  return device.publishAsync(`devices/${deviceId}/telemetry`, JSON.stringify({ ts, temperature }));
}

// Opens a browser that watches one device, and collects everything it receives.
async function watchFromBrowser(deviceId: string) {
  const { port } = httpServer.address() as AddressInfo;
  const token = await createToken(ownerId.toString(), SECRET);
  const browser = connectClient(`http://localhost:${port}`, {
    extraHeaders: { cookie: `token=${token}` },
    forceNew: true,
  });
  browsers.push(browser);

  const received: unknown[] = [];
  browser.on("reading", (reading) => received.push(reading));
  await browser.timeout(2000).emitWithAck("device:watch", { deviceId });
  return received;
}

it("sends a reading only to the browsers that watch its device", async () => {
  const kitchenPage = await watchFromBrowser(kitchenId);
  const bedroomPage = await watchFromBrowser(bedroomId);

  await publish(kitchen, kitchenId, 21);
  await publish(bedroom, bedroomId, 18);

  const fromKitchen = { deviceId: kitchenId, ts, temperature: 21 };
  const fromBedroom = { deviceId: bedroomId, ts, temperature: 18 };
  await vi.waitFor(() => {
    expect(kitchenPage).toContainEqual(fromKitchen);
    expect(bedroomPage).toContainEqual(fromBedroom);
  });
  expect(kitchenPage).not.toContainEqual(fromBedroom);
  expect(bedroomPage).not.toContainEqual(fromKitchen);
});
