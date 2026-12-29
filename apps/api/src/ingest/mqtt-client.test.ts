import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import mqtt, { type MqttClient } from "mqtt";
import pino from "pino";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { Device } from "../devices/device.model.js";
import { Reading } from "../telemetry/reading.model.js";
import { startIngest } from "./mqtt-client.js";

const ADMIN_PASSWORD = "admin-password";
const DEVICE_PASSWORD = "device-password";
// The same settings file that compose.yaml uses, so the tests cover it too.
const BROKER_CONFIG = path.resolve(import.meta.dirname, "../../../../mosquitto/mosquitto.conf");

const kitchenId = new mongoose.Types.ObjectId().toString();
const bedroomId = new mongoose.Types.ObjectId().toString();

let mongo: StartedMongoDBContainer;
let broker: StartedTestContainer;
let ingest: MqttClient; // the code being tested
let kitchen: MqttClient; // plays the part of the kitchen device

function telemetryTopic(deviceId: string) {
  return `devices/${deviceId}/telemetry`;
}

function readingWith(temperature: number) {
  return JSON.stringify({ ts: "2026-12-29T07:00:00Z", temperature });
}

// Runs one admin command on the broker, like you would by hand.
async function dynsec(...args: string[]) {
  const login = ["-u", "admin", "-P", ADMIN_PASSWORD];
  const result = await broker.exec(["mosquitto_ctrl", ...login, "dynsec", ...args]);
  if (result.exitCode !== 0) throw new Error(result.output);
}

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
  await Device.init();
  await Reading.init();

  await dynsec("createRole", "ingest");
  await dynsec(
    ...["addRoleACL", "ingest", "subscribeLiteral"],
    ...["$share/ingest/devices/+/telemetry", "allow"],
  );
  await dynsec("addClientRole", "admin", "ingest");
  await dynsec("createRole", "device");
  await dynsec("addRoleACL", "device", "publishClientSend", "devices/%u/telemetry", "allow");
  await dynsec("createClient", kitchenId, "-p", DEVICE_PASSWORD);
  await dynsec("addClientRole", kitchenId, "device");

  const url = `mqtt://${broker.getHost()}:${broker.getMappedPort(1883)}`;
  ingest = startIngest(url, ADMIN_PASSWORD, pino({ level: "silent" }));
  kitchen = await mqtt.connectAsync(url, { username: kitchenId, password: DEVICE_PASSWORD });
}, 120_000);

afterAll(async () => {
  await ingest.endAsync();
  await kitchen.endAsync();
  await mongoose.disconnect();
  await Promise.all([mongo.stop(), broker.stop()]);
});

beforeEach(async () => {
  await Reading.deleteMany({});
  await Device.deleteMany({});
  const ownerId = new mongoose.Types.ObjectId();
  await Device.create({ _id: kitchenId, ownerId, name: "Kitchen" });
  await Device.create({ _id: bedroomId, ownerId, name: "Bedroom" });

  // Subscribing takes a moment, and messages sent before then are lost. Keep sending until one lands.
  await vi.waitFor(
    async () => {
      await kitchen.publishAsync(telemetryTopic(kitchenId), readingWith(22.5));
      expect(await Reading.countDocuments()).toBeGreaterThan(0);
    },
    { timeout: 10_000, interval: 100 },
  );
}, 20_000);

describe("startIngest", () => {
  it("saves a reading that a device publishes, and marks the device as seen", async () => {
    const [saved] = await Reading.find();
    const device = await Device.findById(kitchenId);

    expect(saved).toMatchObject({ temperature: 22.5 });
    expect(saved?.meta?.deviceId.toString()).toBe(kitchenId);
    expect(device?.lastSeenAt).toBeInstanceOf(Date);
  });

  it("keeps working after a broken message", async () => {
    await kitchen.publishAsync(telemetryTopic(kitchenId), "not json");
    await kitchen.publishAsync(telemetryTopic(kitchenId), readingWith(99));

    await vi.waitFor(async () => {
      expect(await Reading.countDocuments({ temperature: 99 })).toBe(1);
    });
  });

  it("never receives a reading that a device publishes as another device", async () => {
    await kitchen.publishAsync(telemetryTopic(bedroomId), readingWith(50));
    // Messages arrive in order, so once this one is saved, the fake one would have been too.
    await kitchen.publishAsync(telemetryTopic(kitchenId), readingWith(99));

    await vi.waitFor(async () => {
      expect(await Reading.countDocuments({ temperature: 99 })).toBe(1);
    });
    expect(await Reading.countDocuments({ "meta.deviceId": bedroomId })).toBe(0);
  });
});
