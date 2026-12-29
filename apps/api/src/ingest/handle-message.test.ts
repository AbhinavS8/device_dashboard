import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import pino from "pino";
import { Device } from "../devices/device.model.js";
import { Reading } from "../telemetry/reading.model.js";
import { handleMessage } from "./handle-message.js";

const logger = pino({ level: "silent" });
const ts = "2026-12-29T07:00:00Z";

let mongo: StartedMongoDBContainer;
let deviceId: string;

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await Device.init();
  await Reading.init(); // or MongoDB would create an ordinary collection
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

// Every test starts with one device that has never sent anything, and no readings.
beforeEach(async () => {
  await Reading.deleteMany({});
  await Device.deleteMany({});
  const device = await Device.create({ ownerId: new mongoose.Types.ObjectId(), name: "Kitchen" });
  deviceId = device.id;
});

// Pretends to be the broker delivering one message.
function send(topic: string, text: string) {
  return handleMessage(topic, Buffer.from(text), logger);
}

describe("handleMessage", () => {
  it("saves a valid reading and marks the device as seen", async () => {
    await send(
      `devices/${deviceId}/telemetry`,
      JSON.stringify({ ts, temperature: 22.5, humidity: 40 }),
    );

    const readings = await Reading.find();
    expect(readings).toHaveLength(1);
    expect(readings[0]).toMatchObject({ ts: new Date(ts), temperature: 22.5, humidity: 40 });
    expect(readings[0]?.meta?.deviceId.toString()).toBe(deviceId);

    const device = await Device.findById(deviceId);
    expect(device?.lastSeenAt).toBeInstanceOf(Date);
  });

  it.todo("drops a message that isn't JSON");
  it.todo("drops a reading that breaks the schema, and doesn't mark the device as seen");
  it.todo("drops a reading from a device that doesn't exist");
  it.todo("doesn't throw when the database fails");
});
