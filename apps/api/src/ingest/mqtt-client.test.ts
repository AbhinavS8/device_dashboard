import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import mqtt, { type MqttClient } from "mqtt";
import pino from "pino";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { Device } from "../devices/device.model.js";
import { Reading } from "../telemetry/reading.model.js";
import { startIngest } from "./mqtt-client.js";

const reading = JSON.stringify({ ts: "2026-12-29T07:00:00Z", temperature: 22.5 });

let mongo: StartedMongoDBContainer;
let broker: StartedTestContainer;
let ingest: MqttClient; // the code being tested
let publisher: MqttClient; // plays the part of the devices
let topic: string;

beforeAll(async () => {
  [mongo, broker] = await Promise.all([
    new MongoDBContainer("mongo:8").start(),
    new GenericContainer("eclipse-mosquitto:2.1-alpine")
      .withCopyContentToContainer([
        {
          content: "listener 1883\nallow_anonymous true\n",
          target: "/mosquitto/config/mosquitto.conf",
        },
      ])
      .withExposedPorts(1883)
      .withWaitStrategy(Wait.forLogMessage(/mosquitto version .* running/))
      .start(),
  ]);
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await Device.init();
  await Reading.init();

  const url = `mqtt://${broker.getHost()}:${broker.getMappedPort(1883)}`;
  ingest = startIngest(url, pino({ level: "silent" }));
  publisher = await mqtt.connectAsync(url);
}, 120_000);

afterAll(async () => {
  await ingest.endAsync();
  await publisher.endAsync();
  await mongoose.disconnect();
  await Promise.all([mongo.stop(), broker.stop()]);
});

beforeEach(async () => {
  await Reading.deleteMany({});
  await Device.deleteMany({});
  const device = await Device.create({ ownerId: new mongoose.Types.ObjectId(), name: "Kitchen" });
  topic = `devices/${device.id}/telemetry`;

  // Subscribing takes a moment, and messages sent before then are lost. Keep sending until one lands.
  await vi.waitFor(
    async () => {
      await publisher.publishAsync(topic, reading);
      expect(await Reading.countDocuments()).toBeGreaterThan(0);
    },
    { timeout: 10_000, interval: 100 },
  );
}, 20_000);

describe("startIngest", () => {
  it("saves a reading that a device publishes, and marks the device as seen", async () => {
    const [saved] = await Reading.find();
    const device = await Device.findOne({ name: "Kitchen" });

    expect(saved).toMatchObject({ temperature: 22.5 });
    expect(device?.lastSeenAt).toBeInstanceOf(Date);
  });

  it("keeps working after a broken message", async () => {
    const marker = JSON.stringify({ ts: "2026-12-29T07:00:00Z", temperature: 99 });

    await publisher.publishAsync(topic, "not json");
    await publisher.publishAsync(topic, marker);

    await vi.waitFor(async () => {
      expect(await Reading.countDocuments({ temperature: 99 })).toBe(1);
    });
  });
});
